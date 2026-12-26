package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.audit.AuditLogService;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Generates, reviews and locks monthly payroll (DRAFT -> SUBMITTED -> FINALIZED on approval). A run covers every ACTIVE/ON_LEAVE staff member who had
 * joined by month end and has a salary structure in force on the month's last day; staff
 * without one are simply absent from the run. Loss of pay: unpaid days (from approved unpaid leave and staff
 * attendance, or an admin override on a draft) come off the payable days, so the proration factor is
 * (payable days - unpaid days) / calendar days. There is deliberately no separate LOP deduction line: the
 * proration already reduces every earning, and a second line would deduct it twice.
 */
@Service
public class PayrollService {

	static final String TDS_LABEL = "Income tax (TDS)";

	private final PayrollRunRepository runRepository;
	private final PayslipRepository payslipRepository;
	private final PayslipLineRepository lineRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final TeacherAssignmentRepository teacherAssignmentRepository;
	private final SalaryService salaryService;
	private final AuditLogService auditLogService;
	private final GlobalConfigurationService globalConfigurationService;
	private final WorkingDayService workingDayService;
	private final UnpaidDaysCalculator unpaidDaysCalculator;
	private final StaffLoanService staffLoanService;
	private final StatutorySettingsService statutorySettingsService;
	private final StaffStatutoryDetailService staffStatutoryDetailService;
	private final TdsService tdsService;

	public PayrollService(PayrollRunRepository runRepository, PayslipRepository payslipRepository,
			PayslipLineRepository lineRepository, StaffProfileRepository staffProfileRepository,
			TeacherAssignmentRepository teacherAssignmentRepository, SalaryService salaryService,
			AuditLogService auditLogService, GlobalConfigurationService globalConfigurationService,
				WorkingDayService workingDayService, UnpaidDaysCalculator unpaidDaysCalculator,
				StaffLoanService staffLoanService, StatutorySettingsService statutorySettingsService,
				StaffStatutoryDetailService staffStatutoryDetailService, TdsService tdsService) {
		this.runRepository = runRepository;
		this.payslipRepository = payslipRepository;
		this.lineRepository = lineRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.teacherAssignmentRepository = teacherAssignmentRepository;
		this.salaryService = salaryService;
		this.auditLogService = auditLogService;
		this.globalConfigurationService = globalConfigurationService;
		this.workingDayService = workingDayService;
		this.unpaidDaysCalculator = unpaidDaysCalculator;
		this.staffLoanService = staffLoanService;
		this.statutorySettingsService = statutorySettingsService;
		this.staffStatutoryDetailService = staffStatutoryDetailService;
		this.tdsService = tdsService;
	}

	public List<PayrollRun> listRuns() {
		return runRepository.findAllByOrderByPayYearDescPayMonthDescIdDesc();
	}

	public List<Payslip> payslipsOf(PayrollRun run) {
		return payslipRepository.findByPayrollRunIdOrderByStaffNameAsc(run.getId());
	}

	public List<PayslipLine> linesOf(Payslip payslip) {
		return lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId());
	}

	/** Every line of a run in one query, grouped by payslip id (lines in id order). */
	public Map<Long, List<PayslipLine>> linesByPayslip(PayrollRun run) {
		Map<Long, List<PayslipLine>> byPayslip = new java.util.HashMap<>();
		for (PayslipLine line : lineRepository.findByPayslipPayrollRunIdOrderByIdAsc(run.getId())) {
			byPayslip.computeIfAbsent(line.getPayslip().getId(), id -> new java.util.ArrayList<>()).add(line);
		}
		return byPayslip;
	}

	public List<Payslip> finalizedPayslipsFor(Long staffProfileId) {
		return payslipRepository
				.findByStaffProfileIdAndPayrollRunStatusOrderByPayrollRunPayYearDescPayrollRunPayMonthDesc(
						staffProfileId, PayrollRunStatus.FINALIZED);
	}

	/**
	 * A first run for a month; refused while any draft, submitted or finalized run for it already exists. Every
	 * run-lifecycle method below starts by row-locking the month's runs ({@link #lockPeriod}) and
	 * re-validates against what it read under that lock - the run passed in by a caller was loaded
	 * outside this transaction and can be stale.
	 */
	@Transactional
	public PayrollRun generate(YearMonth period) {
		if (!openRuns(lockPeriod(period)).isEmpty()) {
			throw new IllegalStateException("A payroll run already exists for " + period
					+ " - correct a finalized run via a correction run, or discard the draft first");
		}
		return createRun(period, null);
	}

	/** A correction: a fresh draft for the same month that replaces the finalized run once approved. */
	@Transactional
	public PayrollRun startCorrection(PayrollRun finalized) {
		List<PayrollRun> locked = lockPeriod(finalized.period());
		PayrollRun current = freshRun(locked, finalized);
		if (current.getStatus() != PayrollRunStatus.FINALIZED) {
			throw new IllegalStateException("Only a finalized payroll run can be corrected");
		}
		if (openRuns(locked).stream().anyMatch(run -> run.getStatus() != PayrollRunStatus.FINALIZED)) {
			throw new IllegalStateException("A draft or submitted payroll run already exists for " + current.period());
		}
		requireArrearsNotPaidLater(current);
		return createRun(current.period(), current);
	}

	/**
	 * A correction of month K rebuilds the arrears from current data, but arrears for K that a LATER month's run already paid
	 * would be recomputed against a payslip that no longer matches what was paid. Refuse; the difference goes in as an adjustment.
	 */
	private void requireArrearsNotPaidLater(PayrollRun corrected) {
		YearMonth month = corrected.period();
		java.util.Set<Long> staffIds = new java.util.HashSet<>();
		for (Payslip payslip : payslipsOf(corrected)) {
			staffIds.add(payslip.getStaffProfile().getId());
		}
		for (SalaryStructure structure : salaryService.structuresWithSettledArrears()) {
			Long staffId = structure.getStaffProfile().getId();
			if (!staffIds.contains(staffId) || structure.getArrearsFromMonth() == null
					|| month.isBefore(YearMonth.from(structure.getArrearsFromMonth()))) {
				continue;
			}
			// Months from a later revision onward were paid on that revision, not on this structure.
			boolean paidOnLaterRevision = salaryService.historyFor(staffId).stream()
					.anyMatch(later -> later.getEffectiveFrom().isAfter(structure.getEffectiveFrom())
							&& !month.isBefore(YearMonth.from(later.getEffectiveFrom())));
			if (paidOnLaterRevision) {
				continue;
			}
			PayrollRun settledRun = runRepository.findById(structure.getArrearsSettledRunId()).orElse(null);
			if (settledRun != null && settledRun.period().isAfter(month)) {
				throw new IllegalStateException("Arrears for " + month + " were already paid in " + settledRun.period()
						+ "'s run; correct the difference with an adjustment in the current month instead.");
			}
		}
	}

	@Transactional
	public Payslip addAdjustment(Payslip payslip, String label, ComponentType type, BigDecimal amount) {
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("Adjustment amount must be greater than zero");
		}
		if (amount.stripTrailingZeros().scale() > 2) {
			throw new InvalidRequestException("Adjustment amount cannot have more than 2 decimal places");
		}
		lockPeriod(payslip.getPayrollRun().period());
		requireDraft(payslip);
		lineRepository.save(new PayslipLine(payslip, label, type, PayslipLineSource.ADJUSTMENT, scale(amount)));
		return refreshTds(recompute(payslip));
	}

	@Transactional
	public Payslip removeAdjustment(PayslipLine line) {
		Payslip payslip = line.getPayslip();
		lockPeriod(payslip.getPayrollRun().period());
		requireDraft(payslip);
		if (line.getSource() != PayslipLineSource.ADJUSTMENT) {
			throw new IllegalStateException("Only adjustment lines can be removed from a payslip");
		}
		lineRepository.delete(line);
		lineRepository.flush();
		return refreshTds(recompute(payslip));
	}

	/**
	 * Rebuilds every payslip of a DRAFT run from current data (salary structure, statutory settings, loans, income tax) while keeping
	 * adjustments, arrears and unpaid-day figures. The way out when approval refuses because an earlier month was finalized
	 * or a setting changed after the draft was prepared.
	 */
	@Transactional
	public PayrollRun recalculateDraft(PayrollRun run) {
		PayrollRun current = freshRun(lockPeriod(run.period()), run);
		if (current.getStatus() != PayrollRunStatus.DRAFT) {
			throw new IllegalStateException("Only a draft payroll run can be recalculated");
		}
		for (Payslip payslip : payslipsOf(current)) {
			reapplyUnpaid(payslip, phase4Days(payslip));
		}
		if (current.getSupersedes() == null) {
			syncRoster(current);
		}
		auditLogService.record("PayrollRun", current.getId(), "RECALCULATE", PayrollRunStatus.DRAFT, PayrollRunStatus.DRAFT);
		return current;
	}

	/**
	 * Brings a first-run draft in line with the current roster: payslips are added for staff who have become eligible (a structure
	 * was set up, a leaving date entered) and dropped for staff who no longer are. Payslips of staff who stay are untouched, so
	 * their adjustments and unpaid-day overrides survive; a dropped payslip's adjustments go with it. Correction drafts are
	 * exempt: they cover exactly the staff of the run they replace.
	 */
	private void syncRoster(PayrollRun run) {
		YearMonth period = run.period();
		Roster roster = roster(period);
		Set<Long> eligible = new java.util.HashSet<>();
		roster.included().forEach(staff -> eligible.add(staff.getId()));
		Set<Long> have = new java.util.HashSet<>();
		for (Payslip payslip : payslipsOf(run)) {
			Long staffId = payslip.getStaffProfile().getId();
			have.add(staffId);
			if (!eligible.contains(staffId)) {
				lineRepository.deleteAll(lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId()));
				payslipRepository.delete(payslip);
			}
		}
		payslipRepository.flush();
		for (StaffProfile staff : roster.included()) {
			if (!have.contains(staff.getId())) {
				buildPayslip(run, period, staff, salaryService.structureInForce(staff.getId(), period.atEndOfMonth()).orElseThrow(), null);
			}
		}
	}

	@Transactional
	public void discardDraft(PayrollRun run) {
		PayrollRun current = freshRun(lockPeriod(run.period()), run);
		if (current.getStatus() != PayrollRunStatus.DRAFT) {
			throw new IllegalStateException("Only a draft payroll run can be discarded");
		}
		for (Payslip payslip : payslipsOf(current)) {
			lineRepository.deleteAll(lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId()));
			payslipRepository.delete(payslip);
		}
		payslipRepository.flush();
		runRepository.delete(current);
		auditLogService.record("PayrollRun", current.getId(), "DISCARD", current.getStatus(), null);
	}

	/**
	 * Sends a draft for review. Runs the same checks as approval (empty run, negative net pay, a
	 * conflicting finalized run) so problems surface to the preparer, not the reviewer. The draft is
	 * read-only from here until it is approved or returned.
	 */
	@Transactional
	public PayrollRun submit(PayrollRun run) {
		List<PayrollRun> locked = lockPeriod(run.period());
		PayrollRun current = freshRun(locked, run);
		if (current.getStatus() != PayrollRunStatus.DRAFT) {
			throw new IllegalStateException("Only a draft payroll run can be submitted");
		}
		requireFinalizable(locked, current);
		current.submit(requireActor());
		PayrollRun saved = runRepository.save(current);
		auditLogService.record("PayrollRun", saved.getId(), "SUBMIT", PayrollRunStatus.DRAFT, PayrollRunStatus.SUBMITTED);
		return saved;
	}

	/** Sends a submitted run back to the preparer, who can edit and re-submit. The note is mandatory. */
	@Transactional
	public PayrollRun returnToDraft(PayrollRun run, String note) {
		if (note == null || note.isBlank()) {
			throw new InvalidRequestException("A note is required to return a payroll run");
		}
		PayrollRun current = freshRun(lockPeriod(run.period()), run);
		if (current.getStatus() != PayrollRunStatus.SUBMITTED) {
			throw new IllegalStateException("Only a submitted payroll run can be returned");
		}
		current.returnToDraft(note.trim());
		PayrollRun saved = runRepository.save(current);
		auditLogService.record("PayrollRun", saved.getId(), "RETURN", PayrollRunStatus.SUBMITTED,
				Map.of("status", PayrollRunStatus.DRAFT, "note", note.trim()));
		return saved;
	}

	/**
	 * Locks the run (re-checking everything under the lock: no negative net pay, non-empty, no other
	 * finalized run for the month) and supersedes the run a correction replaces. The submitter may not
	 * approve their own run while the organisation requires a second approver (global configuration
	 * PAYROLL_SECOND_APPROVER_REQUIRED, on by default). When it is off, self-approval needs no reason
	 * (one is recorded if given) and the audit record is marked as self-approved.
	 */
	@Transactional
	public PayrollRun approve(PayrollRun run, String selfApprovalReason) {
		List<PayrollRun> locked = lockPeriod(run.period());
		PayrollRun current = freshRun(locked, run);
		if (current.getStatus() != PayrollRunStatus.SUBMITTED) {
			throw new IllegalStateException("Only a submitted payroll run can be approved");
		}
		Long actorId = requireActor();
		boolean selfApproval = actorId.equals(current.getSubmittedBy());
		if (selfApproval) {
			if (!isSelfApprovalAllowed()) {
				throw new IllegalStateException(
						"You submitted this payroll run, so someone else must approve it");
			}
		}
		PayrollRun superseded = requireFinalizable(locked, current);
		current.approve(actorId);
		PayrollRun saved = runRepository.save(current);
		if (superseded != null) {
			staffLoanService.reverseRecoveries(superseded);
			carryPaymentsOver(superseded, saved);
			superseded.markSuperseded();
			runRepository.save(superseded);
			auditLogService.record("PayrollRun", superseded.getId(), "SUPERSEDED", PayrollRunStatus.FINALIZED,
					PayrollRunStatus.SUPERSEDED);
		}
		recordLoanRecoveries(saved);
		settleArrears(saved, superseded);
		auditLogService.record("PayrollRun", saved.getId(), "APPROVE", PayrollRunStatus.SUBMITTED,
				selfApproval ? selfApprovalAudit(selfApprovalReason)
						: Map.of("status", PayrollRunStatus.FINALIZED));
		return saved;
	}

	/**
	 * Marks the arrears this run paid as settled by it. Revisions the replaced run had settled move to the correction when
	 * it still pays them, and become payable again (null) when it no longer does. Idempotent. The structures are row-locked
	 * first so two approvals cannot both claim the same arrears.
	 */
	private void settleArrears(PayrollRun run, PayrollRun superseded) {
		java.util.Set<Long> paid = new java.util.HashSet<>();
		for (PayslipLine line : lineRepository.findByPayslipPayrollRunIdOrderByIdAsc(run.getId())) {
			if (line.getSource() == PayslipLineSource.ARREARS && line.getSalaryStructureId() != null) {
				paid.add(line.getSalaryStructureId());
			}
		}
		Map<Long, SalaryStructure> locked = lockedStructures(paid);
		if (superseded != null) {
			for (SalaryStructure structure : salaryService.structuresSettledBy(superseded.getId())) {
				salaryService.settleArrears(structure, paid.contains(structure.getId()) ? run.getId() : null);
			}
		}
		for (Long structureId : paid) {
			SalaryStructure structure = locked.get(structureId);
			if (structure != null && structure.getArrearsSettledRunId() == null) {
				salaryService.settleArrears(structure, run.getId());
			}
		}
	}

	private Map<Long, SalaryStructure> lockedStructures(java.util.Collection<Long> ids) {
		Map<Long, SalaryStructure> byId = new java.util.HashMap<>();
		for (SalaryStructure structure : salaryService.lockStructures(ids)) {
			byId.put(structure.getId(), structure);
		}
		return byId;
	}

	/** A run whose arrears were paid by another run meanwhile would pay them twice: refuse until it is regenerated. */
	private void requireArrearsUnsettled(PayrollRun current, PayrollRun superseded) {
		List<PayslipLine> arrearsLines = lineRepository.findByPayslipPayrollRunIdOrderByIdAsc(current.getId()).stream()
				.filter(line -> line.getSource() == PayslipLineSource.ARREARS && line.getSalaryStructureId() != null).toList();
		Map<Long, SalaryStructure> locked = lockedStructures(arrearsLines.stream()
				.map(PayslipLine::getSalaryStructureId).collect(java.util.stream.Collectors.toSet()));
		for (PayslipLine line : arrearsLines) {
			SalaryStructure structure = locked.get(line.getSalaryStructureId());
			Long settledBy = structure == null ? null : structure.getArrearsSettledRunId();
			boolean fine = settledBy == null || (superseded != null && settledBy.equals(superseded.getId()));
			if (!fine) {
				throw new IllegalStateException("The arrears on " + line.getPayslip().getStaffName()
						+ "'s payslip were already paid in another payroll run - discard this draft and generate it again");
			}
		}
	}

	/** Loan instalments on a payslip are only recorded against the loan now, when the run is final. */
	private void recordLoanRecoveries(PayrollRun run) {
		Map<Long, Payslip> payslips = new java.util.HashMap<>();
		for (Payslip payslip : payslipsOf(run)) {
			payslips.put(payslip.getId(), payslip);
		}
		for (PayslipLine line : lineRepository.findByPayslipPayrollRunIdOrderByIdAsc(run.getId())) {
			if (line.getSource() == PayslipLineSource.LOAN && line.getStaffLoanId() != null) {
				staffLoanService.recover(run, payslips.get(line.getPayslip().getId()), line.getStaffLoanId(), line.getAmount());
			}
		}
	}

	/**
	 * A salary already paid is remembered on the correction's payslip (see {@link Payslip#settleAgainst}): equal net stays
	 * paid, a higher net becomes UNPAID with only the difference outstanding, a lower net stays paid and shows the overpaid
	 * amount to recover (recovery itself happens outside the system).
	 */
	private void carryPaymentsOver(PayrollRun superseded, PayrollRun correction) {
		Map<Long, Payslip> originals = new java.util.HashMap<>();
		for (Payslip original : payslipsOf(superseded)) {
			originals.put(original.getStaffProfile().getId(), original);
		}
		for (Payslip rebuilt : payslipsOf(correction)) {
			Payslip original = originals.get(rebuilt.getStaffProfile().getId());
			if (original != null && original.totalPaidSoFar().signum() > 0) {
				rebuilt.settleAgainst(original);
				payslipRepository.save(rebuilt);
			}
		}
	}

	/** A correction must keep every staff member whose salary was already paid, or that payment would be lost. */
	private void requirePaidStaffKept(PayrollRun superseded, PayrollRun correction) {
		java.util.Set<Long> kept = new java.util.HashSet<>();
		for (Payslip rebuilt : payslipsOf(correction)) {
			kept.add(rebuilt.getStaffProfile().getId());
		}
		List<String> missing = payslipsOf(superseded).stream()
				.filter(original -> original.totalPaidSoFar().signum() > 0 && !kept.contains(original.getStaffProfile().getId()))
				.map(original -> original.getStaffName() + " (" + original.getEmployeeCode() + ")").toList();
		if (!missing.isEmpty()) {
			throw new IllegalStateException("Salary was already paid to " + String.join(", ", missing)
					+ ", who is not in this correction - include them in the correction or undo their payment first");
		}
	}

	/** Records that one payslip's salary was paid. Only payslips of a FINALIZED run; a paid payslip is first undone to change it. */
	@Transactional
	public Payslip markPaid(Payslip payslip, LocalDate paidOn, PaymentMode mode, String reference) {
		PayrollRun run = lockedFinalizedRun(payslip);
		Payslip current = payslipRepository.findById(payslip.getId())
				.orElseThrow(() -> new IllegalStateException("The payslip no longer exists"));
		if (current.isPaid()) {
			throw new IllegalStateException("This payslip is already marked paid - undo the payment first to change it");
		}
		if (mode == null) {
			throw new InvalidRequestException("A payment mode is required");
		}
		validatePaidOn(run, paidOn);
		current.markPaid(paidOn, mode, blankToNull(reference), requireActor());
		Payslip saved = payslipRepository.save(current);
		auditLogService.record("Payslip", saved.getId(), "MARK_PAID", PaymentStatus.UNPAID, paymentAudit(saved));
		return saved;
	}

	/** Undoes a payment recorded by mistake. */
	@Transactional
	public Payslip markUnpaid(Payslip payslip) {
		lockedFinalizedRun(payslip);
		Payslip current = payslipRepository.findById(payslip.getId())
				.orElseThrow(() -> new IllegalStateException("The payslip no longer exists"));
		if (!current.isPaid()) {
			throw new IllegalStateException("This payslip is not marked paid");
		}
		Map<String, Object> before = paymentAudit(current);
		current.markUnpaid();
		Payslip saved = payslipRepository.save(current);
		auditLogService.record("Payslip", saved.getId(), "MARK_UNPAID", before, PaymentStatus.UNPAID);
		return saved;
	}

	/** Marks every still-UNPAID payslip of a finalized run paid (already-paid ones keep their own details). Returns how many changed. */
	@Transactional
	public int bulkMarkPaid(PayrollRun run, LocalDate paidOn, PaymentMode mode, String referencePrefix) {
		if (mode == null) {
			throw new InvalidRequestException("A payment mode is required");
		}
		return markAllPaid(run, paidOn, mode, blankToNull(referencePrefix), false, "BULK_MARK_PAID");
	}

	/**
	 * For runs finalized before payment recording existed: the same as {@link #bulkMarkPaid} with the mode
	 * optional (left empty when unknown) and the reference "Historical".
	 */
	@Transactional
	public int markHistoricalPaid(PayrollRun run, LocalDate paidOn) {
		return markAllPaid(run, paidOn, null, "Historical", true, "HISTORICAL_MARK_PAID");
	}

	private int markAllPaid(PayrollRun run, LocalDate paidOn, PaymentMode mode, String referencePrefix,
			boolean fixedReference, String action) {
		PayrollRun current = freshRun(lockPeriod(run.period()), run);
		requireFinalized(current);
		validatePaidOn(current, paidOn);
		Long actorId = requireActor();
		int changed = 0;
		for (Payslip payslip : payslipsOf(current)) {
			if (payslip.isPaid()) {
				continue;
			}
			String reference = referencePrefix == null ? null
					: fixedReference ? referencePrefix : truncate(referencePrefix + "-" + payslip.getEmployeeCode());
			payslip.markPaid(paidOn, mode, reference, actorId);
			payslipRepository.save(payslip);
			changed++;
		}
		auditLogService.record("PayrollRun", current.getId(), action, null,
				Map.of("paidOn", paidOn.toString(), "payslipsMarkedPaid", changed));
		return changed;
	}

	private PayrollRun lockedFinalizedRun(Payslip payslip) {
		PayrollRun stale = payslip.getPayrollRun();
		PayrollRun current = freshRun(lockPeriod(stale.period()), stale);
		requireFinalized(current);
		return current;
	}

	private static void requireFinalized(PayrollRun run) {
		if (run.getStatus() != PayrollRunStatus.FINALIZED) {
			throw new IllegalStateException("Payment can only be recorded on a finalized payroll run");
		}
	}

	private void validatePaidOn(PayrollRun run, LocalDate paidOn) {
		if (paidOn == null) {
			throw new InvalidRequestException("A payment date is required");
		}
		if (paidOn.isAfter(workingDayService.today())) {
			throw new InvalidRequestException("The payment date cannot be in the future");
		}
		if (paidOn.isBefore(run.period().atDay(1))) {
			throw new InvalidRequestException("The payment date cannot be before the start of the pay month");
		}
	}

	private static Map<String, Object> paymentAudit(Payslip payslip) {
		Map<String, Object> audit = new java.util.LinkedHashMap<>();
		audit.put("status", payslip.getPaymentStatus());
		audit.put("paidOn", payslip.getPaidOn() == null ? null : payslip.getPaidOn().toString());
		audit.put("mode", payslip.getPaymentMode());
		audit.put("reference", payslip.getPaymentReference());
		return audit;
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static String truncate(String value) {
		return value.length() <= 100 ? value : value.substring(0, 100);
	}

	private static Long requireActor() {
		Long actorId = TenantContext.getActorId();
		if (actorId == null) {
			throw new IllegalStateException("No signed-in user");
		}
		return actorId;
	}

	private static Map<String, Object> selfApprovalAudit(String reason) {
		Map<String, Object> after = new java.util.LinkedHashMap<>();
		after.put("status", "FINALIZED (self-approved)");
		if (reason != null && !reason.isBlank()) {
			after.put("selfApprovalReason", reason.trim());
		}
		return after;
	}

	public boolean isSelfApprovalAllowed() {
		return !globalConfigurationService.isEnabled(GlobalConfigKey.PAYROLL_SECOND_APPROVER_REQUIRED);
	}

	/**
	 * The checks a run must pass to be locked. Refuses while any payslip nets negative - fix it with an
	 * adjustment first - and while the month already has a finalized run other than the one this
	 * correction replaces. Returns the run being replaced, if any.
	 */
	private PayrollRun requireFinalizable(List<PayrollRun> locked, PayrollRun current) {
		PayrollRun superseded = current.getSupersedes();
		if (superseded != null && superseded.getStatus() != PayrollRunStatus.FINALIZED) {
			throw new IllegalStateException("The payroll run being corrected is no longer finalized");
		}
		for (PayrollRun other : locked) {
			boolean replacedByThisRun = superseded != null && other.getId().equals(superseded.getId());
			if (other.getStatus() == PayrollRunStatus.FINALIZED && !replacedByThisRun) {
				throw new IllegalStateException("A finalized payroll run already exists for " + current.period()
						+ " - start a correction run from it instead");
			}
		}
		List<Payslip> payslips = payslipsOf(current);
		if (payslips.isEmpty()) {
			throw new IllegalStateException("The payroll run has no payslips");
		}
		for (Payslip payslip : payslips) {
			if (payslip.getNetPay().signum() < 0) {
				throw new IllegalStateException("Payslip for " + payslip.getStaffName()
						+ " has negative net pay - return the run to draft and adjust it");
			}
		}
		if (superseded != null) {
			requirePaidStaffKept(superseded, current);
		}
		requireArrearsUnsettled(current, superseded);
		requireTdsCurrent(current, payslips);
		return superseded;
	}

	/** Must be the first read of the transaction - see {@link PayrollRunRepository#findPeriodForUpdate}. */
	private List<PayrollRun> lockPeriod(YearMonth period) {
		return runRepository.findPeriodForUpdate(period.getYear(), period.getMonthValue());
	}

	private static List<PayrollRun> openRuns(List<PayrollRun> runs) {
		return runs.stream()
				.filter(run -> run.getStatus() != PayrollRunStatus.SUPERSEDED)
				.toList();
	}

	/** The run as read under the lock - the instance a caller holds may be stale or already discarded. */
	private static PayrollRun freshRun(List<PayrollRun> locked, PayrollRun stale) {
		return locked.stream().filter(run -> run.getId().equals(stale.getId())).findFirst()
				.orElseThrow(() -> new IllegalStateException("The payroll run no longer exists"));
	}

	public enum SkipReason {
		NO_SALARY_STRUCTURE, LEFT_WITHOUT_DATE
	}

	public record SkippedStaff(Long staffProfileId, String employeeCode, String name, SkipReason reason) {
	}

	public record RunPreview(int includedCount, List<SkippedStaff> skippedStaff) {
	}

	private record Roster(List<StaffProfile> included, List<SkippedStaff> skipped) {
	}

	private static String fullName(StaffProfile staff) {
		Person person = staff.getPerson();
		return (person.getFirstName() + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
	}

	/**
	 * Who a first run for the month covers and who it leaves out, by the createRun rules: employed on at least one day of the
	 * month; a leaver needs a leaving date; a structure must be in force on the month's last day. Structures are read in one
	 * query for the whole organisation, not per staff.
	 */
	private Roster roster(YearMonth period) {
		Set<Long> withStructure = salaryService.staffIdsWithStructureBy(period.atEndOfMonth());
		List<StaffProfile> included = new java.util.ArrayList<>();
		List<SkippedStaff> skipped = new java.util.ArrayList<>();
		for (StaffProfile staff : staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.values()))) {
			if (!PayrollProration.employedDuring(period, staff.getDateOfJoining(), staff.getDateOfLeaving())) {
				continue;
			}
			boolean left = staff.getStatus() == StaffProfileStatus.RESIGNED || staff.getStatus() == StaffProfileStatus.TERMINATED;
			if (left && staff.getDateOfLeaving() == null) {
				skipped.add(new SkippedStaff(staff.getId(), staff.getEmployeeCode(), fullName(staff), SkipReason.LEFT_WITHOUT_DATE));
			} else if (!withStructure.contains(staff.getId())) {
				skipped.add(new SkippedStaff(staff.getId(), staff.getEmployeeCode(), fullName(staff), SkipReason.NO_SALARY_STRUCTURE));
			} else {
				included.add(staff);
			}
		}
		return new Roster(included, skipped);
	}

	/** What generating a run for the month would include and leave out. Nothing is stored. */
	public RunPreview previewRun(YearMonth period) {
		Roster roster = roster(period);
		return new RunPreview(roster.included().size(), roster.skipped());
	}

	/** Staff employed in the run's month who have no payslip in it, with the reason. Computed on read. */
	public List<SkippedStaff> skippedStaff(PayrollRun run) {
		Set<Long> withPayslip = new java.util.HashSet<>();
		payslipsOf(run).forEach(slip -> withPayslip.add(slip.getStaffProfile().getId()));
		return roster(run.period()).skipped().stream().filter(skip -> !withPayslip.contains(skip.staffProfileId())).toList();
	}

	/**
	 * A first run covers the current roster. A correction covers exactly the staff of the run it
	 * replaces (someone who has since resigned must keep their payslip) and carries its manual
	 * adjustment lines over.
	 */
	private PayrollRun createRun(YearMonth period, PayrollRun supersedes) {
		PayrollRun run = runRepository.save(new PayrollRun(period, supersedes));
		LocalDate periodEnd = period.atEndOfMonth();
		int payslipCount = 0;
		if (supersedes == null) {
			// Leavers are included too: someone who resigned part-way through the month is owed that month's pay.
			// A leaver with no recorded leaving date (legacy data) cannot be placed in time and stays excluded (see roster).
			for (StaffProfile staff : roster(period).included()) {
				buildPayslip(run, period, staff, salaryService.structureInForce(staff.getId(), periodEnd).orElseThrow(), null);
				payslipCount++;
			}
		} else {
			for (Payslip original : payslipsOf(supersedes)) {
				StaffProfile staff = original.getStaffProfile();
				Optional<SalaryStructure> structure = salaryService.structureInForce(staff.getId(), periodEnd);
				if (structure.isEmpty() || !PayrollProration.employedDuring(period, staff.getDateOfJoining(), staff.getDateOfLeaving())) {
					continue;
				}
				// Manual unpaid-days overrides survive a correction; automatic figures are recomputed from current data.
				UnpaidOverride carried = original.getUnpaidDaysSource() == UnpaidDaysSource.MANUAL
						? new UnpaidOverride(original.getUnpaidDays(), original.getUnpaidDaysNote()) : null;
				Payslip rebuilt = buildPayslip(run, period, staff, structure.get(), carried);
				for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(original.getId())) {
					if (line.getSource() == PayslipLineSource.ADJUSTMENT) {
						lineRepository.save(new PayslipLine(rebuilt, line.getLabel(), line.getType(),
								PayslipLineSource.ADJUSTMENT, line.getAmount()));
					}
				}
				refreshTds(recompute(rebuilt));
				payslipCount++;
			}
		}
		auditLogService.record("PayrollRun", run.getId(), "GENERATE", null, period + " (" + payslipCount + " payslips)");
		return run;
	}

	private record UnpaidOverride(BigDecimal days, String note) {
	}

	private Payslip buildPayslip(PayrollRun run, YearMonth period, StaffProfile staff, SalaryStructure structure,
			UnpaidOverride override) {
		Person person = staff.getPerson();
		String name = (person.getFirstName() + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
		boolean teacher = !teacherAssignmentRepository.findByTeacherPersonId(person.getId()).isEmpty();
		BigDecimal basic = scale(structure.getBasicAmount());
		Payslip payslip = new Payslip(run, staff, name, teacher, basic);
		// Percent-of-basic lines are computed on the full monthly basic, then every line is prorated (see PayrollProration).
		PayrollProration.Days phase4 = PayrollProration.daysFor(period, staff.getDateOfJoining(), staff.getDateOfLeaving());
		if (override != null) {
			BigDecimal carried = override.days().min(phase4.payableDays());
			payslip.applyUnpaid(carried, UnpaidDaysSource.MANUAL, override.note());
		} else {
			payslip.applyUnpaid(autoUnpaidDays(period, staff), UnpaidDaysSource.AUTO, null);
		}
		PayrollProration.Days days = phase4.minusUnpaid(payslip.getUnpaidDays());
		payslip.applyDays(days.calendarDays(), days.payableDays());
		payslip = payslipRepository.save(payslip);

		writeStructureLines(payslip, basic, structure, days);
		recompute(payslip);
		writeArrearsLines(payslip, period, run.getSupersedes());
		recompute(payslip);
		writeStatutoryLines(payslip, period, structure);
		recompute(payslip);
		writeLoanLines(payslip, period, run.getSupersedes());
		return recompute(payslip);
	}

	/**
	 * One ARREARS earning line per revision that still owes arrears (normally one): the netted difference between what the
	 * revised structure would have paid and what the finalized payslips of the months since it took effect did pay (see
	 * {@link ArrearsCalculator}). Not prorated by this month's days. A revision counts as owing when no run has paid it yet or the
	 * run that paid it is the one this correction replaces. A negative total is never created as a negative earning: the payslip
	 * carries a warning instead and the arrears stay payable.
	 */
	private void writeArrearsLines(Payslip payslip, YearMonth period, PayrollRun supersedes) {
		Long staffId = payslip.getStaffProfile().getId();
		List<SalaryStructure> history = salaryService.historyFor(staffId);
		List<Payslip> finalized = null;
		ArrearsPaid arrearsPaidByMonth = null;
		List<String> warnings = new java.util.ArrayList<>();
		for (SalaryStructure structure : salaryService.structuresWithArrears(staffId)) {
			Long settledBy = structure.getArrearsSettledRunId();
			boolean owing = settledBy == null || (supersedes != null && settledBy.equals(supersedes.getId()));
			YearMonth from = YearMonth.from(structure.getArrearsFromMonth());
			if (!owing || !from.isBefore(period)) {
				continue;
			}
			// Months after a later revision took effect were paid on that later structure, not this one.
			YearMonth to = period.minusMonths(1);
			for (SalaryStructure later : history) {
				if (later.getEffectiveFrom().isAfter(structure.getEffectiveFrom())) {
					YearMonth beforeLater = YearMonth.from(later.getEffectiveFrom()).minusMonths(1);
					to = beforeLater.isBefore(to) ? beforeLater : to;
				}
			}
			if (finalized == null) {
				finalized = finalizedPayslipsFor(staffId);
			}
			if (arrearsPaidByMonth == null) {
				arrearsPaidByMonth = arrearsAlreadyPaidByMonth(finalized, supersedes);
			}
			for (ArrearsCalculator.ParsedNote note : arrearsPaidByMonth.collapsed()) {
				if (!note.collapsedFrom().isAfter(to) && !note.collapsedTo().isBefore(from)) {
					throw new InvalidRequestException("Arrears for " + arrearsPaidByMonth.detail() + " overlap months already paid as arrears ("
							+ ArrearsCalculator.rangeText(note.collapsedFrom(), note.collapsedTo()) + ") that are not itemised by month, so they"
							+ " cannot be worked out safely - contact support");
				}
			}
			List<ArrearsCalculator.PaidMonth> paid = new java.util.ArrayList<>();
			for (Payslip past : finalized) {
				YearMonth month = past.getPayrollRun().period();
				if (!month.isBefore(from) && !month.isAfter(to)) {
					ArrearsCalculator.PaidMonth paidMonth = ArrearsCalculator.PaidMonth.of(past, linesOf(past));
					BigDecimal arrearsPaid = arrearsPaidByMonth.byMonth().get(month);
					if (arrearsPaid != null) {
						paidMonth = paidMonth.withArrearsPaid(arrearsPaid);
					}
					paid.add(paidMonth);
				}
			}
			List<ArrearsCalculator.StructureLine> lines = salaryService.linesOf(structure).stream()
					.map(line -> new ArrearsCalculator.StructureLine(line.getComponent().getType(),
							line.getComponent().getCalculationBasis(), line.getValue())).toList();
			ArrearsCalculator.Result result = ArrearsCalculator.calculate(scale(structure.getBasicAmount()), lines, from, to, paid);
			if (result.months().isEmpty() || result.total().signum() == 0) {
				continue;
			}
			if (result.payable()) {
				lineRepository.save(PayslipLine.arrears(payslip, result.label(), scale(result.total()), ArrearsCalculator.fitNote(result), structure.getId(),
							result.basicShare() == null ? null : scale(result.basicShare())));
			}
			else {
				warnings.add("Arrears for " + result.periodText() + " net to " + scale(result.total()).toPlainString()
						+ " (the revised structure pays less than was paid), so none were added; recovery is not supported");
			}
		}
		String warning = warnings.isEmpty() ? null : truncate255(String.join("; ", warnings));
		payslip.applyArrears(BigDecimal.ZERO, warning);
	}

	/** Arrears paid per month, plus the month ranges whose per-month split was lost (collapsed note), per payslip owner. */
	private record ArrearsPaid(Map<YearMonth, BigDecimal> byMonth, List<ArrearsCalculator.ParsedNote> collapsed, String detail) {
	}

	/**
	 * Arrears already paid per salary month by earlier finalized payslips of the same staff member (read from each ARREARS
	 * line's per-month note), so a later revision's arrears for that month only pay what is still missing. The replaced run's
	 * own lines are excluded: they are being recomputed. A note collapsed because it was too long cannot be split by month;
	 * arrears that overlap its range are refused rather than risk paying a month twice.
	 */
	private ArrearsPaid arrearsAlreadyPaidByMonth(List<Payslip> finalized, PayrollRun supersedes) {
		Map<YearMonth, BigDecimal> byMonth = new java.util.HashMap<>();
		List<ArrearsCalculator.ParsedNote> collapsed = new java.util.ArrayList<>();
		for (Payslip past : finalized) {
			if (supersedes != null && past.getPayrollRun().getId().equals(supersedes.getId())) {
				continue;
			}
			for (PayslipLine line : linesOf(past)) {
				if (line.getSource() != PayslipLineSource.ARREARS || line.getNote() == null) {
					continue;
				}
				ArrearsCalculator.ParsedNote parsed = ArrearsCalculator.parseNote(line.getNote());
				parsed.amounts().forEach((month, amount) -> byMonth.merge(month, amount, BigDecimal::add));
				if (parsed.collapsedFrom() != null) {
					collapsed.add(parsed);
				}
			}
		}
		return new ArrearsPaid(byMonth, collapsed, past(finalized));
	}

	private static String past(List<Payslip> finalized) {
		return finalized.isEmpty() ? "" : finalized.get(0).getStaffName();
	}

	private static String truncate255(String value) {
		return value.length() <= 255 ? value : value.substring(0, 255);
	}

	/**
	 * Employee PF, ESI and Professional Tax as STATUTORY deduction lines, from the settings effective for the month (all off
	 * unless an admin enabled them). Runs after the ARREARS lines and before the LOAN lines, so the loan net-pay cap sees them.
	 * Employer PF/ESI and the wages used go on the payslip itself, never into net pay. Recomputed from current settings every time
	 * (corrections, unpaid-days changes). See {@link StatutoryCalculator} for the rules; all rates are unverified defaults.
	 *
	 * <p>TDS (phase 10) is written last, as one more DEDUCTION line after Professional Tax; see {@link TdsCalculator}. Its base is
	 * {@code payslip.getGrossEarnings()} here (earned gross including arrears, before statutory/loan/adjustment lines).
	 */
	private void writeStatutoryLines(Payslip payslip, YearMonth period, SalaryStructure structure) {
		payslip.applyStatutory(null, null, null, null);
		payslip.applyTds(null, null);
		BigDecimal fullGross = fullMonthlyGross(structure);
		writePfEsiPtLines(payslip, period, fullGross);
		writeTdsLine(payslip, period, fullGross);
	}

	private BigDecimal fullMonthlyGross(SalaryStructure structure) {
		BigDecimal fullGross = scale(structure.getBasicAmount());
		for (SalaryStructureLine line : salaryService.linesOf(structure)) {
			if (line.getComponent().getType() == ComponentType.EARNING) {
				fullGross = fullGross.add(PayrollProration.monthlyAmount(line.getComponent().getCalculationBasis(),
						scale(structure.getBasicAmount()), line.getValue()));
			}
		}
		return fullGross;
	}

	static final String TDS_FROZEN_NOTE = "Income tax kept from the original payslip because later months are already finalized.";

	/** What a payslip's income-tax line should be: the monthly amount, the working figures stored on the payslip, and whether it is frozen. */
	private record TdsOutcome(BigDecimal monthly, BigDecimal annualTax, BigDecimal ytdBefore, boolean frozen) {
	}

	/** Earned gross of the payslip: every earning line, adjustments included (the same basis the year-to-date uses). */
	private BigDecimal earningsOf(Payslip payslip) {
		BigDecimal base = BigDecimal.ZERO;
		for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId())) {
			if (line.getType() == ComponentType.EARNING) {
				base = base.add(line.getAmount());
			}
		}
		return base;
	}

	/**
	 * The income tax this payslip should carry, or empty when TDS is off for its month. A correction of a month whose financial
	 * year already has a later FINALIZED month keeps the superseded payslip's amount: re-taxing it would make the later months'
	 * year-to-date wrong, and they are final.
	 */
	private Optional<TdsOutcome> expectedTds(Payslip payslip, YearMonth period, BigDecimal fullGross) {
		Optional<TdsCalculator.Result> result = tdsService.compute(payslip, period, earningsOf(payslip), fullGross);
		if (result.isEmpty()) {
			return Optional.empty();
		}
		PayrollRun supersedes = payslip.getPayrollRun().getSupersedes();
		if (supersedes != null && laterMonthFinalizedInSameYear(payslip.getStaffProfile().getId(), period)) {
			Optional<Payslip> original = payslipRepository.findByPayrollRunIdAndStaffProfileId(supersedes.getId(),
					payslip.getStaffProfile().getId());
			if (original.isPresent()) {
				BigDecimal kept = BigDecimal.ZERO;
				for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(original.get().getId())) {
					if (line.getSource() == PayslipLineSource.TDS) {
						kept = kept.add(line.getAmount());
					}
				}
				return Optional.of(new TdsOutcome(scale(kept), original.get().getTdsProjectedAnnualTax(),
						original.get().getTdsYtdBefore(), true));
			}
		}
		return Optional.of(new TdsOutcome(scale(result.get().monthlyTds()), result.get().annualTax(), result.get().ytdTds(), false));
	}

	private boolean laterMonthFinalizedInSameYear(Long staffId, YearMonth period) {
		LocalDate yearStart = TdsCalculator.financialYearStart(period);
		return finalizedPayslipsFor(staffId).stream().map(slip -> slip.getPayrollRun().period())
				.anyMatch(month -> month.isAfter(period) && TdsCalculator.financialYearStart(month).equals(yearStart));
	}

	private void writeTdsLine(Payslip payslip, YearMonth period, BigDecimal fullGross) {
		Optional<TdsOutcome> outcome = expectedTds(payslip, period, fullGross);
		if (outcome.isEmpty()) {
			return;
		}
		payslip.applyTds(outcome.get().annualTax(), outcome.get().ytdBefore());
		payslip.applyArrears(payslip.getArrearsAmount(), withFrozenNote(payslip.getArrearsWarning(), outcome.get().frozen()));
		if (outcome.get().monthly().signum() > 0) {
			lineRepository.save(PayslipLine.tds(payslip, TDS_LABEL, outcome.get().monthly()));
		}
	}

	private static String withFrozenNote(String warning, boolean frozen) {
		String rest = warning == null ? "" : warning.replace(TDS_FROZEN_NOTE, "").replaceAll("^; ", "").trim();
		String combined = frozen ? (rest.isEmpty() ? TDS_FROZEN_NOTE : TDS_FROZEN_NOTE + "; " + rest) : rest;
		return combined.isEmpty() ? null : truncate255(combined);
	}

	/**
	 * Re-derives the TDS line from the payslip's current lines (adjustments are part of the base). Used whenever draft lines change
	 * after the statutory step. Does nothing when TDS is off for the month or the structure has ended.
	 */
	private Payslip refreshTds(Payslip payslip) {
		YearMonth period = payslip.getPayrollRun().period();
		if (!tdsService.isEnabled(period)) {
			return payslip;
		}
		Optional<SalaryStructure> structure = salaryService.structureInForce(payslip.getStaffProfile().getId(), period.atEndOfMonth());
		if (structure.isEmpty()) {
			return payslip;
		}
		List<PayslipLine> existing = lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId()).stream()
				.filter(line -> line.getSource() == PayslipLineSource.TDS).toList();
		if (!existing.isEmpty()) {
			lineRepository.deleteAll(existing);
			lineRepository.flush();
		}
		payslip.applyTds(null, null);
		writeTdsLine(payslip, period, fullMonthlyGross(structure.get()));
		return recompute(payslip);
	}

	/**
	 * Approval must not lock a stale income tax: an earlier month finalized, or a regime/PAN/settings change, since the draft was
	 * prepared would make the stored line differ from a fresh calculation.
	 */
	private void requireTdsCurrent(PayrollRun run, List<Payslip> payslips) {
		YearMonth period = run.period();
		if (!tdsService.isEnabled(period)) {
			return;
		}
		for (Payslip payslip : payslips) {
			Optional<SalaryStructure> structure = salaryService.structureInForce(payslip.getStaffProfile().getId(), period.atEndOfMonth());
			if (structure.isEmpty()) {
				continue;
			}
			Optional<TdsOutcome> expected = expectedTds(payslip, period, fullMonthlyGross(structure.get()));
			if (expected.isEmpty()) {
				continue;
			}
			BigDecimal onSlip = BigDecimal.ZERO;
			for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId())) {
				if (line.getSource() == PayslipLineSource.TDS) {
					onSlip = onSlip.add(line.getAmount());
				}
			}
			if (expected.get().monthly().compareTo(scale(onSlip)) != 0) {
				throw new IllegalStateException("Income tax for " + payslip.getStaffName()
						+ " changed since this run was prepared (an earlier month was finalized or settings changed)."
						+ " Return it to draft and recalculate.");
			}
		}
	}

	/** The TDS working of a payslip that had TDS applied: the calculation recomputed from current data, and what was actually deducted. */
	public record TdsWorking(TdsCalculator.Result result, BigDecimal deducted) {
	}

	/**
	 * Recomputes the TDS working shown as "How was this calculated?". Year-to-date comes from the finalized payslips before the month
	 * and the structure and settings are the current ones, so a payslip finalized long ago can differ from what it deducted:
	 * {@code deducted} is the amount actually on the payslip.
	 */
	public Optional<TdsWorking> tdsWorking(Payslip payslip) {
		if (payslip.getTdsProjectedAnnualTax() == null) {
			return Optional.empty();
		}
		YearMonth period = payslip.getPayrollRun().period();
		Optional<SalaryStructure> structure = salaryService.structureInForce(payslip.getStaffProfile().getId(), period.atEndOfMonth());
		if (structure.isEmpty()) {
			return Optional.empty();
		}
		BigDecimal base = BigDecimal.ZERO;
		BigDecimal deducted = BigDecimal.ZERO;
		for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId())) {
			if (line.getType() == ComponentType.EARNING) {
				base = base.add(line.getAmount());
			}
			if (line.getSource() == PayslipLineSource.TDS) {
				deducted = deducted.add(line.getAmount());
			}
		}
		BigDecimal tdsDeducted = deducted;
		return tdsService.compute(payslip, period, base, fullMonthlyGross(structure.get())).map(result -> new TdsWorking(result, tdsDeducted));
	}

	private void writePfEsiPtLines(Payslip payslip, YearMonth period, BigDecimal fullGross) {
		StatutorySettingsService.Effective effective = statutorySettingsService.effectiveFor(period);
		if (!effective.settings().anyEnabled()) {
			return;
		}
		BigDecimal earnedBasic = BigDecimal.ZERO;
		BigDecimal arrears = BigDecimal.ZERO;
		BigDecimal arrearsBasic = BigDecimal.ZERO; // null as soon as one arrears line has no recorded basic share
		for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId())) {
			if (line.getSource() == PayslipLineSource.BASIC) {
				earnedBasic = earnedBasic.add(line.getAmount());
			} else if (line.getSource() == PayslipLineSource.ARREARS) {
				arrears = arrears.add(line.getAmount());
				arrearsBasic = arrearsBasic == null || line.getBasicShare() == null ? null : arrearsBasic.add(line.getBasicShare());
			}
		}
		boolean pfOptOut = staffStatutoryDetailService.find(payslip.getStaffProfile().getId())
				.map(StaffStatutoryDetail::isPfOptOut).orElse(false);
		StatutoryCalculator.Result result = StatutoryCalculator.calculate(effective.settings(), effective.slabs(), pfOptOut,
				new StatutoryCalculator.Input(earnedBasic, arrears, arrearsBasic, payslip.getGrossEarnings(), fullGross,
						period.getMonthValue()));
		payslip.applyStatutory(result.pfWage(), result.employerPf(), result.esiWage(), result.employerEsi());
		saveStatutoryLine(payslip, "Provident Fund (PF)", result.employeePf());
		saveStatutoryLine(payslip, "ESI", result.employeeEsi());
		saveStatutoryLine(payslip, "Professional Tax", result.professionalTax());
	}

	private void saveStatutoryLine(Payslip payslip, String label, BigDecimal amount) {
		if (amount != null && amount.signum() > 0) {
			lineRepository.save(PayslipLine.statutory(payslip, label, scale(amount)));
		}
	}

	/**
	 * One DEDUCTION line per active loan: the instalment (not prorated), limited to the outstanding balance and to what
	 * keeps net pay from going negative. Provisional while the run is a draft - nothing is recorded against the loan
	 * until approval. On a correction the superseded run's own recoveries are treated as not yet taken.
	 */
	private void writeLoanLines(Payslip payslip, YearMonth period, PayrollRun supersedes) {
		BigDecimal available = payslip.getNetPay().max(BigDecimal.ZERO);
		for (StaffLoanService.Due due : staffLoanService.installmentsDue(payslip.getStaffProfile().getId(), period, supersedes)) {
			BigDecimal amount = due.installment().min(available);
			available = available.subtract(amount);
			if (amount.signum() <= 0) {
				continue;
			}
			String label = due.loan().getLoanType() == StaffLoanType.ADVANCE ? "Salary advance recovery" : "Loan recovery";
			if (amount.compareTo(due.installment()) < 0) {
				label += " (instalment " + due.installment().toPlainString() + " reduced to keep net pay from going negative)";
			} else if (due.limitedByOutstanding()) {
				label += " (final instalment)";
			}
			lineRepository.save(PayslipLine.loanRecovery(payslip, label, scale(amount), due.loan().getId()));
		}
	}

	private BigDecimal autoUnpaidDays(YearMonth period, StaffProfile staff) {
		return unpaidDaysCalculator.unpaidDays(staff, PayrollProration.windowStart(period, staff.getDateOfJoining()),
				PayrollProration.windowEnd(period, staff.getDateOfLeaving()));
	}

	/** Basic and structure lines, each prorated by the payable days (which already exclude unpaid days). */
	private void writeStructureLines(Payslip payslip, BigDecimal basic, SalaryStructure structure, PayrollProration.Days days) {
		lineRepository.save(new PayslipLine(payslip, "Basic", ComponentType.EARNING, PayslipLineSource.BASIC,
				PayrollProration.prorate(basic, days)));
		for (SalaryStructureLine line : salaryService.linesOf(structure)) {
			SalaryComponent component = line.getComponent();
			BigDecimal amount = PayrollProration.monthlyAmount(component.getCalculationBasis(), basic, line.getValue());
			lineRepository.save(new PayslipLine(payslip, component.getName(), component.getType(),
					PayslipLineSource.STRUCTURE, PayrollProration.prorate(amount, days)));
		}
	}

	/**
	 * Sets the unpaid days of a draft payslip by hand (a multiple of 0.5, from 0 up to the payable days before loss of
	 * pay, with a mandatory note) and recomputes it. The figure is then MANUAL: a correction run keeps it, and only
	 * {@link #resetUnpaidDays} brings the automatic figure back.
	 */
	@Transactional
	public Payslip setUnpaidDays(Payslip payslip, BigDecimal unpaidDays, String note) {
		lockPeriod(payslip.getPayrollRun().period());
		requireDraft(payslip);
		Payslip current = payslipRepository.findById(payslip.getId())
				.orElseThrow(() -> new IllegalStateException("The payslip no longer exists"));
		if (unpaidDays == null || unpaidDays.signum() < 0) {
			throw new InvalidRequestException("Unpaid days cannot be negative");
		}
		if (unpaidDays.multiply(BigDecimal.valueOf(2)).stripTrailingZeros().scale() > 0) {
			throw new InvalidRequestException("Unpaid days must be a multiple of 0.5");
		}
		if (note == null || note.isBlank()) {
			throw new InvalidRequestException("A note is required to adjust unpaid days");
		}
		if (note.trim().length() > 255) {
			throw new InvalidRequestException("The note cannot be longer than 255 characters");
		}
		PayrollProration.Days phase4 = phase4Days(current);
		if (unpaidDays.compareTo(phase4.payableDays()) > 0) {
			throw new InvalidRequestException("Unpaid days cannot exceed the " + phase4.payableDays().stripTrailingZeros().toPlainString()
					+ " days this staff member is employed in the month");
		}
		Map<String, Object> before = unpaidAudit(current);
		current.applyUnpaid(unpaidDays.setScale(1, RoundingMode.UNNECESSARY), UnpaidDaysSource.MANUAL, note.trim());
		Payslip saved = reapplyUnpaid(current, phase4);
		auditLogService.record("Payslip", saved.getId(), "SET_UNPAID_DAYS", before, unpaidAudit(saved));
		return saved;
	}

	/** Drops a manual override and restores the automatically calculated unpaid days. */
	@Transactional
	public Payslip resetUnpaidDays(Payslip payslip) {
		lockPeriod(payslip.getPayrollRun().period());
		requireDraft(payslip);
		Payslip current = payslipRepository.findById(payslip.getId())
				.orElseThrow(() -> new IllegalStateException("The payslip no longer exists"));
		Map<String, Object> before = unpaidAudit(current);
		current.applyUnpaid(autoUnpaidDays(payslip.getPayrollRun().period(), current.getStaffProfile()), UnpaidDaysSource.AUTO, null);
		Payslip saved = reapplyUnpaid(current, phase4Days(current));
		auditLogService.record("Payslip", saved.getId(), "RESET_UNPAID_DAYS", before, unpaidAudit(saved));
		return saved;
	}

	private static PayrollProration.Days phase4Days(Payslip payslip) {
		StaffProfile staff = payslip.getStaffProfile();
		return PayrollProration.daysFor(payslip.getPayrollRun().period(), staff.getDateOfJoining(), staff.getDateOfLeaving());
	}

	/**
	 * The unpaid days are already set on the payslip: rebuild its basic and structure lines at the new proration (adjustment
	 * lines are kept, re-created after them so the line order stays basic, structure, adjustments) and recompute totals.
	 */
	private Payslip reapplyUnpaid(Payslip payslip, PayrollProration.Days phase4) {
		YearMonth period = payslip.getPayrollRun().period();
		StaffProfile staff = payslip.getStaffProfile();
		SalaryStructure structure = salaryService.structureInForce(staff.getId(), period.atEndOfMonth())
				.orElseThrow(() -> new IllegalStateException("No salary structure is in force for " + payslip.getStaffName()
						+ " in " + period + ", so the payslip cannot be recalculated"));
		PayrollProration.Days days = phase4.minusUnpaid(payslip.getUnpaidDays());
		payslip.applyDays(days.calendarDays(), days.payableDays());
		List<PayslipLine> existing = lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId());
		List<PayslipLine> adjustments = existing.stream().filter(line -> line.getSource() == PayslipLineSource.ADJUSTMENT).toList();
		List<PayslipLine> adjustmentCopies = adjustments.stream().map(line -> new PayslipLine(payslip, line.getLabel(),
				line.getType(), PayslipLineSource.ADJUSTMENT, line.getAmount())).toList();
		// Arrears do not depend on this month's days, so they are carried over unchanged.
		List<PayslipLine> arrearsCopies = existing.stream().filter(line -> line.getSource() == PayslipLineSource.ARREARS)
				.map(line -> PayslipLine.arrears(payslip, line.getLabel(), line.getAmount(), line.getNote(), line.getSalaryStructureId(), line.getBasicShare())).toList();
		lineRepository.deleteAll(existing);
		lineRepository.flush();
		writeStructureLines(payslip, payslip.getBasicAmount(), structure, days);
		lineRepository.saveAll(arrearsCopies);
		recompute(payslip);
		writeStatutoryLines(payslip, period, structure);
		recompute(payslip);
		writeLoanLines(payslip, period, payslip.getPayrollRun().getSupersedes());
		lineRepository.saveAll(adjustmentCopies);
		return refreshTds(recompute(payslip));
	}

	private static Map<String, Object> unpaidAudit(Payslip payslip) {
		Map<String, Object> audit = new java.util.LinkedHashMap<>();
		audit.put("unpaidDays", payslip.getUnpaidDays());
		audit.put("source", payslip.getUnpaidDaysSource());
		audit.put("note", payslip.getUnpaidDaysNote());
		audit.put("netPay", payslip.getNetPay());
		return audit;
	}

	private Payslip recompute(Payslip payslip) {
		BigDecimal earnings = BigDecimal.ZERO;
		BigDecimal deductions = BigDecimal.ZERO;
		BigDecimal arrears = BigDecimal.ZERO;
		for (PayslipLine line : lineRepository.findByPayslipIdOrderByIdAsc(payslip.getId())) {
			if (line.getSource() == PayslipLineSource.ARREARS) {
				arrears = arrears.add(line.getAmount());
			}
			if (line.getType() == ComponentType.EARNING) {
				earnings = earnings.add(line.getAmount());
			} else {
				deductions = deductions.add(line.getAmount());
			}
		}
		payslip.applyTotals(earnings, deductions);
		payslip.applyArrears(arrears, payslip.getArrearsWarning());
		return payslipRepository.save(payslip);
	}

	private void requireDraft(Payslip payslip) {
		// Re-read: the run reference on a loaded payslip can predate a finalize.
		PayrollRun run = runRepository.findById(payslip.getPayrollRun().getId()).orElseThrow();
		if (run.getStatus() != PayrollRunStatus.DRAFT) {
			throw new IllegalStateException("Payslips are locked unless the payroll run is a draft - return a submitted run first to edit");
		}
	}

	private static BigDecimal scale(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}
}
