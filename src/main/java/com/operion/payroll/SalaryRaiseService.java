package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The part of a salary raise that every kind of raise shares: lock the staff rows, re-read what is stored, check every row,
 * and only if all rows pass create the new salary structure versions (components carried over). All or nothing: one bad row
 * saves nothing. The appraisal raise adds its own rules through {@link Hooks}; the general raise has none.
 */
@Service
public class SalaryRaiseService {

	public static final int MAX_ROWS = 500;
	public static final BigDecimal MAX_BASIC = new BigDecimal("999999999999.99");
	private static final int MAX_LISTED = 10;
	static final String STALE = "The salary changed since this list was loaded";

	/** One requested raise. {@code currentBasic} is only compared with what is stored, never used in a calculation. */
	public record Item(Long staffProfileId, BigDecimal currentBasic, BigDecimal newBasic) {
	}

	/** The structure in force (null when there is none) and why nobody can raise this person now (null when someone can). */
	public record Current(SalaryStructure structure, String blockedReason) {
	}

	/** A person the general raise could list. */
	public record Candidate(Long staffProfileId, String name, String employeeCode, String designation, BigDecimal currentBasic,
			LocalDate currentEffectiveFrom, String blockedReason) {
	}

	/** Extra rules of one kind of raise. Both run after the staff row is locked and re-read; a returned text refuses that row. */
	public interface Hooks {

		/** A reason nobody can pass; asked before the shared blocked rules. */
		default String blocked(Item item, StaffProfile staff) {
			return null;
		}

		/** A reason the caller may not raise this person, asked after the blocked rules and before the amount rules. */
		default String refused(Item item, StaffProfile staff) {
			return null;
		}

		/** Called per saved raise, in request order, inside the transaction. */
		default void created(Item item, StaffProfile staff, SalaryStructure previous, SalaryStructure created) {
		}
	}

	private record Loaded(SalaryStructure structure, List<SalaryStructureLine> lines, String blockedReason) {
	}

	private final StaffProfileRepository staffProfileRepository;
	private final SalaryStructureRepository structureRepository;
	private final SalaryStructureLineRepository lineRepository;
	private final SalaryService salaryService;
	private final CampusScope campusScope;
	private final AuditLogService auditLogService;
	private final EntityManager entityManager;

	public SalaryRaiseService(StaffProfileRepository staffProfileRepository, SalaryStructureRepository structureRepository,
			SalaryStructureLineRepository lineRepository, SalaryService salaryService, CampusScope campusScope,
			AuditLogService auditLogService, EntityManager entityManager) {
		this.staffProfileRepository = staffProfileRepository;
		this.structureRepository = structureRepository;
		this.lineRepository = lineRepository;
		this.salaryService = salaryService;
		this.campusScope = campusScope;
		this.auditLogService = auditLogService;
		this.entityManager = entityManager;
	}

	public static String nameOf(StaffProfile staff) {
		String last = staff.getPerson().getLastName();
		return (staff.getPerson().getFirstName() + " " + (last == null ? "" : last)).trim();
	}

	/** Current structure and blocked reason for each staff member, with a handful of queries for any number of people. */
	@Transactional(readOnly = true)
	public Map<Long, Current> currents(Collection<StaffProfile> staff) {
		Map<Long, Current> result = new HashMap<>();
		load(staff, false).forEach((id, loaded) -> result.put(id, new Current(loaded.structure(), loaded.blockedReason())));
		return result;
	}

	/** Active and on-leave staff in the caller's campuses (narrowed to {@code campusId} plus org-wide staff), by name. */
	@Transactional(readOnly = true)
	public List<Candidate> candidates(Long campusId) {
		List<StaffProfile> staff = staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE)).stream()
				.filter(s -> {
					Long own = s.getCampus() == null ? null : s.getCampus().getId();
					return campusScope.allows(own) && (campusId == null || own == null || campusId.equals(own));
				}).toList();
		Map<Long, Current> currents = currents(staff);
		return staff.stream().map(s -> {
			Current current = currents.get(s.getId());
			SalaryStructure structure = current.structure();
			return new Candidate(s.getId(), nameOf(s), s.getEmployeeCode(), s.getDesignation() == null ? null : s.getDesignation().getName(),
					structure == null ? null : structure.getBasicAmount(), structure == null ? null : structure.getEffectiveFrom(),
					current.blockedReason());
		}).sorted(Comparator.comparing(Candidate::name, String.CASE_INSENSITIVE_ORDER).thenComparing(Candidate::staffProfileId)).toList();
	}

	/** A raise that is not tied to an appraisal. */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public int applyGeneral(List<Item> items, LocalDate effectiveFrom, boolean payArrears) {
		checkCount(items.size());
		return apply(items, effectiveFrom, payArrears, new Hooks() {
			@Override
			public void created(Item item, StaffProfile staff, SalaryStructure previous, SalaryStructure created) {
				auditLogService.record("SalaryStructure", created.getId(), "RAISE", previous.getBasicAmount(),
						Map.of("staffProfileId", staff.getId(), "newBasic", created.getBasicAmount(), "effectiveFrom", created.getEffectiveFrom().toString(),
								"payArrears", payArrears));
			}
		}, List.of());
	}

	public static void checkCount(int rows) {
		if (rows < 1 || rows > MAX_ROWS) {
			throw new InvalidRequestException("Choose between 1 and " + MAX_ROWS + " people to raise");
		}
	}

	/**
	 * Locks the staff rows in ascending id order in a READ_COMMITTED transaction (a second caller who waited on the lock then
	 * sees the first one's raise), refreshes them from the database so nothing loaded before the lock supplies a checked value,
	 * checks every row, and saves only when all pass. {@code earlierFailures} are rows the caller already refused ("Name: reason").
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public int apply(List<Item> items, LocalDate effectiveFrom, boolean payArrears, Hooks hooks, List<String> earlierFailures) {
		if (effectiveFrom == null) {
			throw new InvalidRequestException("The effective date is required");
		}
		Set<Long> seen = new LinkedHashSet<>();
		for (Item item : items) {
			if (item.staffProfileId() == null || !seen.add(item.staffProfileId())) {
				throw new InvalidRequestException("Each person can be listed only once");
			}
		}
		Map<Long, StaffProfile> locked = new LinkedHashMap<>();
		for (Long id : new TreeSet<>(seen)) {
			StaffProfile staff = staffProfileRepository.findWithLockById(id)
					.orElseThrow(() -> new IllegalArgumentException("No staff member with id " + id));
			entityManager.refresh(staff);
			if (!campusScope.allows(staff.getCampus() == null ? null : staff.getCampus().getId())) {
				throw new IllegalArgumentException("No staff member with id " + id);
			}
			locked.put(id, staff);
		}
		Map<Long, Loaded> loaded = load(locked.values(), true);
		List<String> failures = new ArrayList<>(earlierFailures);
		for (Item item : items) {
			StaffProfile staff = locked.get(item.staffProfileId());
			String reason = refusal(item, staff, loaded.get(staff.getId()), effectiveFrom, payArrears, hooks);
			if (reason != null) {
				failures.add(nameOf(staff) + ": " + reason);
			}
		}
		if (!failures.isEmpty()) {
			throw new InvalidRequestException(combine(failures));
		}
		for (Item item : items) {
			StaffProfile staff = locked.get(item.staffProfileId());
			Loaded before = loaded.get(staff.getId());
			List<SalaryService.LineInput> lines = before.lines().stream()
					.map(line -> new SalaryService.LineInput(line.getComponent(), line.getValue())).toList();
			SalaryStructure created;
			try {
				created = salaryService.createStructure(staff, effectiveFrom, item.newBasic(), lines, payArrears);
			} catch (IllegalStateException e) {
				throw new InvalidRequestException(nameOf(staff) + ": " + e.getMessage());
			}
			hooks.created(item, staff, before.structure(), created);
		}
		return items.size();
	}

	private String refusal(Item item, StaffProfile staff, Loaded loaded, LocalDate effectiveFrom, boolean payArrears, Hooks hooks) {
		String reason = hooks.blocked(item, staff);
		if (reason == null) {
			reason = loaded.blockedReason();
		}
		if (reason == null) {
			reason = hooks.refused(item, staff);
		}
		if (reason != null) {
			return reason;
		}
		SalaryStructure current = loaded.structure();
		BigDecimal stored = current.getBasicAmount();
		BigDecimal newBasic = item.newBasic();
		if (item.currentBasic() == null || newBasic == null) {
			return "The current and the new basic are required";
		}
		if (item.currentBasic().compareTo(stored) != 0) {
			return STALE;
		}
		if (newBasic.stripTrailingZeros().scale() > 2) {
			return "The new basic can have at most 2 decimal places";
		}
		if (newBasic.compareTo(MAX_BASIC) > 0) {
			return "The new basic cannot be more than " + MAX_BASIC.toPlainString();
		}
		if (newBasic.compareTo(stored) <= 0) {
			return "The new basic must be higher than the current basic of " + stored.toPlainString();
		}
		if (!effectiveFrom.isAfter(current.getEffectiveFrom())) {
			return "The raise must take effect after the current salary structure (" + current.getEffectiveFrom() + ")";
		}
		if (payArrears) {
			try {
				salaryService.checkArrears(staff.getId(), effectiveFrom);
			} catch (IllegalStateException e) {
				return e.getMessage();
			}
		}
		return null;
	}

	/** Up to ten "Name: reason" lines, then "and N more". */
	public static String combine(List<String> failures) {
		StringBuilder message = new StringBuilder(String.join("\n", failures.subList(0, Math.min(MAX_LISTED, failures.size()))));
		if (failures.size() > MAX_LISTED) {
			message.append("\nand ").append(failures.size() - MAX_LISTED).append(" more");
		}
		return message.toString();
	}

	private Map<Long, Loaded> load(Collection<StaffProfile> staff, boolean refreshComponents) {
		Map<Long, Loaded> result = new HashMap<>();
		if (staff.isEmpty()) {
			return result;
		}
		List<Long> ids = staff.stream().map(StaffProfile::getId).toList();
		Map<Long, SalaryStructure> latest = new HashMap<>();
		structureRepository.findLatestForStaff(ids).forEach(s -> latest.put(s.getStaffProfile().getId(), s));
		Map<Long, List<SalaryStructureLine>> lines = new HashMap<>();
		if (!latest.isEmpty()) {
			lineRepository.findWithComponentsByStructureIds(latest.values().stream().map(SalaryStructure::getId).toList())
					.forEach(line -> lines.computeIfAbsent(line.getSalaryStructure().getId(), k -> new ArrayList<>()).add(line));
		}
		if (refreshComponents) {
			Map<Long, SalaryComponent> components = new HashMap<>();
			lines.values().forEach(list -> list.forEach(line -> components.putIfAbsent(line.getComponent().getId(), line.getComponent())));
			components.values().forEach(entityManager::refresh);
		}
		for (StaffProfile member : staff) {
			SalaryStructure structure = latest.get(member.getId());
			List<SalaryStructureLine> own = structure == null ? List.of() : lines.getOrDefault(structure.getId(), List.of());
			result.put(member.getId(), new Loaded(structure, own, blocked(member, structure, own)));
		}
		return result;
	}

	private static String blocked(StaffProfile staff, SalaryStructure structure, List<SalaryStructureLine> lines) {
		if (staff.getStatus() != StaffProfileStatus.ACTIVE && staff.getStatus() != StaffProfileStatus.ON_LEAVE) {
			return "This person is no longer active staff";
		}
		if (structure == null) {
			return "This person has no salary structure yet. Set one up in payroll first";
		}
		return lines.stream().map(SalaryStructureLine::getComponent).filter(c -> c.getStatus() != SalaryComponentStatus.ACTIVE).findFirst()
				.map(c -> "The salary component " + c.getName()
						+ " is inactive. Activate it, or give this person a new salary structure without it, then confirm the raise")
				.orElse(null);
	}
}
