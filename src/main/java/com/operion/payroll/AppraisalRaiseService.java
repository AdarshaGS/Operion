package com.operion.payroll;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.performance.AppraisalService;
import com.operion.performance.ManagerRatingPolicy;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Turns a closed appraisal cycle into salary raises, many people at once, confirmed by someone who manages payroll. The
 * shared checks and the saving live in {@link SalaryRaiseService}. Two kinds of "no": blocked (nobody can pass) and not
 * eligible under the person's group rules (only the school owner, and only with a written reason).
 */
@Service
public class AppraisalRaiseService {

	public static final int MAX_REASON = 500;
	public static final String ONLY_OWNER = "Only the school owner can give a raise to someone who is not eligible";
	static final String ALREADY = "A raise has already been confirmed for this person in this cycle";

	/** The raise that was confirmed; {@code appliedAt} is when it was saved. */
	public record Applied(BigDecimal oldBasic, BigDecimal newBasic, LocalDate effectiveFrom, Instant appliedAt, String overrideReason) {
	}

	public record Candidate(Long personId, String name, String employeeCode, String designation, String groupName, Double managerRating,
			Boolean eligible, List<String> reasons, String blockedReason, boolean callerIsOwner, BigDecimal raisePercent,
			BigDecimal currentBasic, LocalDate currentEffectiveFrom, Applied applied) {
	}

	public record Candidates(boolean closed, boolean callerIsOwner, List<Candidate> candidates) {
	}

	/** One requested raise. {@code overrideReason} counts only for someone who is not eligible. */
	public record Row(Long personId, BigDecimal currentBasic, BigDecimal newBasic, String overrideReason) {
	}

	private final AppraisalService appraisalService;
	private final StaffProfileRepository staffProfileRepository;
	private final SalaryRaiseService salaryRaiseService;
	private final AppraisalRaiseRepository raiseRepository;
	private final AuditLogService auditLogService;
	private final ManagerRatingPolicy ownerPolicy;
	private final CampusScope campusScope;

	public AppraisalRaiseService(AppraisalService appraisalService, StaffProfileRepository staffProfileRepository,
			SalaryRaiseService salaryRaiseService, AppraisalRaiseRepository raiseRepository, AuditLogService auditLogService,
			ManagerRatingPolicy ownerPolicy, CampusScope campusScope) {
		this.appraisalService = appraisalService;
		this.staffProfileRepository = staffProfileRepository;
		this.salaryRaiseService = salaryRaiseService;
		this.raiseRepository = raiseRepository;
		this.auditLogService = auditLogService;
		this.ownerPolicy = ownerPolicy;
		this.campusScope = campusScope;
	}

	/** Never fails for someone who cannot be raised: it answers with the reason. An unknown cycle or person, or one outside the caller's campuses, is "not found". */
	@Transactional(readOnly = true)
	public Candidate view(Long cycleId, Long personId) {
		AppraisalService.RaiseBasis basis = appraisalService.raiseBasis(cycleId, personId);
		StaffProfile profile = staffProfileRepository.findByPersonId(personId).orElse(null);
		if (!campusScope.allows(profile == null ? basis.campusId() : campusOf(profile))) {
			throw new IllegalArgumentException("No person with id " + personId);
		}
		return build(cycleId, List.of(basis), profile == null ? Map.of() : Map.of(personId, profile)).get(0);
	}

	/** Everyone in the cycle the caller may see, narrowed to a campus (plus org-wide staff) when asked. */
	@Transactional(readOnly = true)
	public Candidates candidates(Long cycleId, Long campusId) {
		List<AppraisalService.RaiseBasis> bases = appraisalService.raiseBases(cycleId);
		Map<Long, StaffProfile> profiles = profilesOf(bases.stream().map(AppraisalService.RaiseBasis::personId).toList());
		List<AppraisalService.RaiseBasis> listed = bases.stream().filter(b -> {
			StaffProfile profile = profiles.get(b.personId());
			Long own = profile == null ? b.campusId() : campusOf(profile);
			return campusScope.allows(own) && (campusId == null || own == null || campusId.equals(own));
		}).toList();
		boolean closed = appraisalService.cycles().stream().filter(c -> c.id().equals(cycleId)).findFirst()
				.map(c -> c.status() == com.operion.performance.AppraisalCycleStatus.CLOSED).orElseThrow(() -> new IllegalArgumentException("No appraisal cycle with id " + cycleId));
		return new Candidates(closed, ownerPolicy.callerIsOwner(), build(cycleId, listed, profiles));
	}

	/**
	 * Confirms the raises of many people from one closed cycle, all or nothing. Everything is checked on the server; the
	 * {@code currentBasic} a client sends is only compared with the stored one.
	 */
	@Transactional(isolation = Isolation.READ_COMMITTED)
	public int apply(Long cycleId, LocalDate effectiveFrom, boolean payArrears, List<Row> rows) {
		SalaryRaiseService.checkCount(rows == null ? 0 : rows.size());
		Set<Long> seen = new java.util.HashSet<>();
		for (Row row : rows) {
			if (row.personId() == null || !seen.add(row.personId())) {
				throw new InvalidRequestException("Each person can be listed only once");
			}
		}
		Map<Long, AppraisalService.RaiseBasis> bases = appraisalService.raiseBases(cycleId).stream()
				.collect(Collectors.toMap(AppraisalService.RaiseBasis::personId, Function.identity(), (a, b) -> a));
		Map<Long, StaffProfile> profiles = profilesOf(rows.stream().map(Row::personId).toList());
		boolean owner = ownerPolicy.callerIsOwner();
		List<String> early = new ArrayList<>();
		List<SalaryRaiseService.Item> items = new ArrayList<>();
		Map<Long, Row> rowByStaff = new HashMap<>();
		Map<Long, AppraisalService.RaiseBasis> basisByStaff = new HashMap<>();
		for (Row row : rows) {
			AppraisalService.RaiseBasis basis = bases.get(row.personId());
			if (basis == null) {
				basis = appraisalService.raiseBasis(cycleId, row.personId());
			}
			StaffProfile profile = profiles.get(row.personId());
			if (profile == null) {
				early.add(basis.name() + ": This person has no staff profile");
				continue;
			}
			if (!campusScope.allows(campusOf(profile))) {
				throw new IllegalArgumentException("No person with id " + row.personId());
			}
			items.add(new SalaryRaiseService.Item(profile.getId(), row.currentBasic(), row.newBasic()));
			rowByStaff.put(profile.getId(), row);
			basisByStaff.put(profile.getId(), basis);
		}
		Map<Long, AppraisalRaise> existing = new HashMap<>();
		boolean[] existingLoaded = { false };
		SalaryRaiseService.Hooks hooks = new SalaryRaiseService.Hooks() {
			@Override
			public String blocked(SalaryRaiseService.Item item, StaffProfile staff) {
				if (!existingLoaded[0]) {
					// First asked after the staff rows are locked, so a raise a concurrent caller just saved is seen.
					raiseRepository.findByCycleIdAndPersonIdIn(cycleId, profiles.keySet()).forEach(r -> existing.put(r.getPersonId(), r));
					existingLoaded[0] = true;
				}
				AppraisalService.RaiseBasis basis = basisByStaff.get(staff.getId());
				if (existing.containsKey(basis.personId())) {
					return ALREADY;
				}
				return basis.closed() ? null : openMessage(basis);
			}

			@Override
			public String refused(SalaryRaiseService.Item item, StaffProfile staff) {
				if (Boolean.TRUE.equals(basisByStaff.get(staff.getId()).eligible())) {
					return null;
				}
				if (!owner) {
					return ONLY_OWNER;
				}
				String reason = trimmed(rowByStaff.get(staff.getId()).overrideReason());
				if (reason == null) {
					return "A reason is needed to raise someone who is not eligible";
				}
				return reason.length() > MAX_REASON ? "The reason can be at most " + MAX_REASON + " characters" : null;
			}

			@Override
			public void created(SalaryRaiseService.Item item, StaffProfile staff, SalaryStructure previous, SalaryStructure created) {
				AppraisalService.RaiseBasis basis = basisByStaff.get(staff.getId());
				String reason = Boolean.TRUE.equals(basis.eligible()) ? null : trimmed(rowByStaff.get(staff.getId()).overrideReason());
				AppraisalRaise saved;
				try {
					saved = raiseRepository.saveAndFlush(new AppraisalRaise(cycleId, basis.personId(), staff.getId(), created.getId(),
							previous.getBasicAmount(), created.getBasicAmount(), created.getEffectiveFrom(), reason));
				} catch (DataIntegrityViolationException e) {
					// Last guard: the unique (cycle, person) key, when two callers got past the checks together.
					throw new IllegalStateException(basis.name() + ": " + ALREADY);
				}
				Map<String, Object> after = new LinkedHashMap<>();
				after.put("cycleId", cycleId);
				after.put("personId", basis.personId());
				after.put("staffProfileId", staff.getId());
				after.put("salaryStructureId", created.getId());
				after.put("oldBasic", saved.getOldBasic());
				after.put("newBasic", saved.getNewBasic());
				after.put("effectiveFrom", saved.getEffectiveFrom().toString());
				after.put("payArrears", payArrears);
				after.put("eligible", basis.eligible());
				if (reason != null) {
					after.put("overrideReason", reason);
				}
				auditLogService.record("AppraisalRaise", saved.getId(), "CREATE", null, after);
			}
		};
		return salaryRaiseService.apply(items, effectiveFrom, payArrears, hooks, early);
	}

	private List<Candidate> build(Long cycleId, List<AppraisalService.RaiseBasis> bases, Map<Long, StaffProfile> profiles) {
		Map<Long, SalaryRaiseService.Current> currents = salaryRaiseService.currents(profiles.values());
		Map<Long, AppraisalRaise> raises = new HashMap<>();
		raiseRepository.findByCycleId(cycleId).forEach(r -> raises.put(r.getPersonId(), r));
		boolean owner = ownerPolicy.callerIsOwner();
		List<Candidate> result = new ArrayList<>();
		for (AppraisalService.RaiseBasis basis : bases) {
			StaffProfile profile = profiles.get(basis.personId());
			SalaryRaiseService.Current current = profile == null ? null : currents.get(profile.getId());
			AppraisalRaise raise = raises.get(basis.personId());
			String blocked;
			if (raise != null) {
				blocked = ALREADY;
			} else if (!basis.closed()) {
				blocked = openMessage(basis);
			} else if (profile == null) {
				blocked = "This person has no staff profile";
			} else {
				blocked = current.blockedReason();
			}
			SalaryStructure structure = current == null ? null : current.structure();
			result.add(new Candidate(basis.personId(), basis.name(), basis.employeeCode(), basis.designation(), basis.groupName(),
					basis.managerRating(), basis.eligible(), basis.reasons() == null ? List.of() : basis.reasons(), blocked, owner,
					basis.raisePercent(), structure == null ? null : structure.getBasicAmount(),
					structure == null ? null : structure.getEffectiveFrom(), raise == null ? null : applied(raise)));
		}
		return result;
	}

	private Map<Long, StaffProfile> profilesOf(List<Long> personIds) {
		Map<Long, StaffProfile> profiles = new HashMap<>();
		if (!personIds.isEmpty()) {
			staffProfileRepository.findByPersonIdIn(personIds).forEach(p -> profiles.putIfAbsent(p.getPerson().getId(), p));
		}
		return profiles;
	}

	private static String openMessage(AppraisalService.RaiseBasis basis) {
		return basis.cycleName() + " is still open. Close the cycle before confirming raises";
	}

	private static Long campusOf(StaffProfile profile) {
		return profile.getCampus() == null ? null : profile.getCampus().getId();
	}

	private static String trimmed(String text) {
		if (text == null) {
			return null;
		}
		String t = text.trim();
		return t.isEmpty() ? null : t;
	}

	private static Applied applied(AppraisalRaise raise) {
		return new Applied(raise.getOldBasic(), raise.getNewBasic(), raise.getEffectiveFrom(), raise.getCreatedAt(), raise.getOverrideReason());
	}
}
