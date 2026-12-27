package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import com.operion.audit.AuditLogService;
import com.operion.calendar.WorkingDayService;
import com.operion.hr.StaffProfile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SalaryService {

	/** One requested line of a new structure. */
	public record LineInput(SalaryComponent component, BigDecimal value) {
	}

	private final SalaryComponentRepository componentRepository;
	private final SalaryStructureRepository structureRepository;
	private final SalaryStructureLineRepository lineRepository;
	private final AuditLogService auditLogService;
	private final PayslipRepository payslipRepository;
	private final WorkingDayService workingDayService;

	public SalaryService(SalaryComponentRepository componentRepository, SalaryStructureRepository structureRepository,
			SalaryStructureLineRepository lineRepository, AuditLogService auditLogService,
			PayslipRepository payslipRepository, WorkingDayService workingDayService) {
		this.payslipRepository = payslipRepository;
		this.workingDayService = workingDayService;
		this.componentRepository = componentRepository;
		this.structureRepository = structureRepository;
		this.lineRepository = lineRepository;
		this.auditLogService = auditLogService;
	}

	public List<SalaryComponent> listComponents() {
		return componentRepository.findAllByOrderByNameAsc();
	}

	@Transactional
	public SalaryComponent createComponent(String name, ComponentType type, CalculationBasis basis) {
		if (name != null && componentRepository.existsByNameIgnoreCase(name.trim())) {
			throw new IllegalStateException("A salary component named " + name.trim() + " already exists");
		}
		SalaryComponent component = componentRepository.save(new SalaryComponent(name, type, basis));
		auditLogService.record("SalaryComponent", component.getId(), "CREATE", null, component.getName());
		return component;
	}

	/** Deactivating stops a component being used in new structures; existing ones keep it. */
	@Transactional
	public SalaryComponent changeComponentStatus(SalaryComponent component, SalaryComponentStatus status) {
		SalaryComponentStatus previous = component.getStatus();
		component.changeStatus(status);
		SalaryComponent saved = componentRepository.save(component);
		auditLogService.record("SalaryComponent", saved.getId(), "STATUS_CHANGE", previous, status);
		return saved;
	}

	public List<SalaryStructure> historyFor(Long staffProfileId) {
		return structureRepository.findByStaffProfileIdOrderByEffectiveFromDesc(staffProfileId);
	}

	/** The structure in force on the given date, if any. */
	public Optional<SalaryStructure> structureInForce(Long staffProfileId, LocalDate date) {
		return structureRepository
				.findFirstByStaffProfileIdAndEffectiveFromLessThanEqualOrderByEffectiveFromDesc(staffProfileId, date);
	}

	/** Ids of staff with a structure in force on the date, loaded in one query. */
	public Set<Long> staffIdsWithStructureBy(LocalDate date) {
		return new HashSet<>(structureRepository.findStaffIdsWithStructureEffectiveBy(date));
	}

	/** Ids of staff with at least one structure, loaded in one query. */
	public Set<Long> staffIdsWithAnyStructure() {
		return new HashSet<>(structureRepository.findStaffIdsWithAnyStructure());
	}

	public List<SalaryStructureLine> linesOf(SalaryStructure structure) {
		return lineRepository.findBySalaryStructureId(structure.getId());
	}

	/**
	 * Adds a new structure version. It must take effect after the staff member's latest one -
	 * backdating would rewrite what past payroll was computed against.
	 */
	@Transactional
	public SalaryStructure createStructure(StaffProfile staff, LocalDate effectiveFrom, BigDecimal basicAmount,
			List<LineInput> lines) {
		return createStructure(staff, effectiveFrom, basicAmount, lines, false);
	}

	/**
	 * As above; with payArrears the revision also owes arrears from its effective month (the first of that month). That is
	 * allowed only when the effective month is before the current month and the staff member has a FINALIZED payslip in
	 * or after it - otherwise there is nothing already paid to correct. The first run after this pays them.
	 */
	@Transactional
	public SalaryStructure createStructure(StaffProfile staff, LocalDate effectiveFrom, BigDecimal basicAmount,
			List<LineInput> lines, boolean payArrears) {
		YearMonth effectiveMonth = effectiveFrom == null ? null : YearMonth.from(effectiveFrom);
		if (payArrears) {
			checkArrears(staff.getId(), effectiveFrom);
		}
		Optional<SalaryStructure> latest = structureRepository
				.findFirstByStaffProfileIdOrderByEffectiveFromDesc(staff.getId());
		if (latest.isPresent() && !effectiveFrom.isAfter(latest.get().getEffectiveFrom())) {
			throw new IllegalStateException("A new salary structure must take effect after the current one ("
					+ latest.get().getEffectiveFrom() + ")");
		}
		Set<Long> seen = new HashSet<>();
		for (LineInput line : lines) {
			if (line.component().getStatus() != SalaryComponentStatus.ACTIVE) {
				throw new IllegalStateException("Component " + line.component().getName() + " is inactive");
			}
			if (!seen.add(line.component().getId())) {
				throw new IllegalStateException("Component " + line.component().getName() + " is listed twice");
			}
		}
		SalaryStructure structure = new SalaryStructure(staff, effectiveFrom, basicAmount);
		if (payArrears && effectiveMonth != null) {
			structure.requestArrears(effectiveMonth.atDay(1));
		}
		structure = structureRepository.save(structure);
		for (LineInput line : lines) {
			lineRepository.save(new SalaryStructureLine(structure, line.component(), line.value()));
		}
		auditLogService.record("SalaryStructure", structure.getId(), "CREATE", null,
				"staff " + staff.getId() + " from " + effectiveFrom + (payArrears ? " (with arrears)" : ""));
		return structure;
	}

	/** The arrears rules on their own (nothing saved): throws IllegalStateException when a revision from this date cannot carry arrears. */
	public void checkArrears(Long staffProfileId, LocalDate effectiveFrom) {
		if (effectiveFrom == null) {
			return;
		}
		YearMonth effectiveMonth = YearMonth.from(effectiveFrom);
		if (!effectiveMonth.isBefore(YearMonth.from(workingDayService.today()))) {
			throw new IllegalStateException("Arrears can only be paid when the revision takes effect in a past month");
		}
		if (!hasFinalizedPayslipFrom(staffProfileId, effectiveMonth)) {
			throw new IllegalStateException("There is no finalized payslip from " + effectiveMonth
					+ " onward for this staff member, so there are no arrears to pay");
		}
	}

	/** A staff member a bulk setup left alone, and why. */
	public record BulkSkip(Long staffProfileId, String reason) {
	}

	public record BulkResult(int created, List<BulkSkip> skipped) {
	}

	/**
	 * One structure for many staff in a single transaction: each goes through the same {@link #createStructure} validation as a
	 * single create, so the first failure rolls everything back. Bulk setup never pays arrears (payArrears is always false):
	 * a revision that should pay arrears must be entered per person. With skipStaffWithStructure, staff who already have any
	 * structure are left alone and reported; without it they hit the single-create rule (the new one must take effect after
	 * the current one).
	 */
	@Transactional
	public BulkResult createStructures(List<StaffProfile> staff, LocalDate effectiveFrom, BigDecimal basicAmount,
			List<LineInput> lines, boolean skipStaffWithStructure) {
		Set<Long> withStructure = skipStaffWithStructure
				? new HashSet<>(structureRepository.findStaffIdsWithAnyStructure()) : Set.of();
		List<BulkSkip> skipped = new java.util.ArrayList<>();
		List<Long> createdStaffIds = new java.util.ArrayList<>();
		Long firstStructureId = null;
		for (StaffProfile member : staff) {
			if (withStructure.contains(member.getId())) {
				skipped.add(new BulkSkip(member.getId(), "Already has a salary structure"));
				continue;
			}
			SalaryStructure structure = createStructure(member, effectiveFrom, basicAmount, lines, false);
			firstStructureId = firstStructureId == null ? structure.getId() : firstStructureId;
			createdStaffIds.add(member.getId());
		}
		if (firstStructureId != null) {
			// audit_logs.entity_id is NOT NULL, so the bulk entry is anchored on the first structure it created.
			auditLogService.record("SalaryStructure", firstStructureId, "BULK_CREATE", null,
					java.util.Map.of("effectiveFrom", effectiveFrom.toString(), "createdForStaff", createdStaffIds,
							"skippedCount", skipped.size()));
		}
		return new BulkResult(createdStaffIds.size(), skipped);
	}

	/** Structures of the staff member that asked for arrears, paid or not, oldest first. */
	public List<SalaryStructure> structuresWithArrears(Long staffProfileId) {
		return structureRepository.findByStaffProfileIdAndArrearsFromMonthIsNotNullOrderByEffectiveFromAsc(staffProfileId);
	}

	public List<SalaryStructure> structuresSettledBy(Long runId) {
		return structureRepository.findByArrearsSettledRunId(runId);
	}

	/** Every structure whose arrears a run has already paid. */
	public List<SalaryStructure> structuresWithSettledArrears() {
		return structureRepository.findByArrearsSettledRunIdIsNotNull();
	}

	/**
	 * The given structures, row-locked (tenant-scoped): the arrears-settled check and the settle that follows it must not
	 * interleave with another approval. Call inside the transaction, after the period lock.
	 */
	public List<SalaryStructure> lockStructures(Collection<Long> ids) {
		return ids.isEmpty() ? List.of() : structureRepository.findAllByIdForUpdate(ids);
	}

	public Optional<SalaryStructure> findStructure(Long id) {
		return structureRepository.findById(id);
	}

	/** Records which run paid the arrears of a revision; null makes them payable again. */
	public void settleArrears(SalaryStructure structure, Long runId) {
		structure.settleArrears(runId);
		structureRepository.save(structure);
	}

	private boolean hasFinalizedPayslipFrom(Long staffProfileId, YearMonth month) {
		return payslipRepository.findByStaffProfileIdAndPayrollRunStatusOrderByPayrollRunPayYearDescPayrollRunPayMonthDesc(
				staffProfileId, PayrollRunStatus.FINALIZED).stream()
				.anyMatch(slip -> !slip.getPayrollRun().period().isBefore(month));
	}
}
