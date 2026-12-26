package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.operion.audit.AuditLogService;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Staff loans and salary advances. Payroll reads them while building a payslip ({@link #installmentsDue}) and records
 * recoveries only when a run is approved ({@link #recover}); a correction's approval first undoes the recoveries of the run
 * it supersedes ({@link #reverseRecoveries}), so the loan balance always matches the finalized runs.
 */
@Service
public class StaffLoanService {

	/** What payroll should recover from one loan this month, before the net-pay cap is applied. */
	public record Due(StaffLoan loan, BigDecimal installment, boolean limitedByOutstanding) {
	}

	private final StaffLoanRepository loanRepository;
	private final StaffLoanRecoveryRepository recoveryRepository;
	private final AuditLogService auditLogService;
	private final WorkingDayService workingDayService;

	public StaffLoanService(StaffLoanRepository loanRepository, StaffLoanRecoveryRepository recoveryRepository,
			AuditLogService auditLogService, WorkingDayService workingDayService) {
		this.loanRepository = loanRepository;
		this.recoveryRepository = recoveryRepository;
		this.auditLogService = auditLogService;
		this.workingDayService = workingDayService;
	}

	@Transactional
	public StaffLoan create(StaffProfile staff, StaffLoanType type, BigDecimal principal, BigDecimal installment,
			LocalDate startMonth, String note) {
		if (type == null) {
			throw new InvalidRequestException("A loan type is required");
		}
		requireMoney(principal, "Principal");
		requireMoney(installment, "Monthly instalment");
		if (installment.compareTo(principal) > 0) {
			throw new InvalidRequestException("The monthly instalment cannot exceed the principal");
		}
		if (startMonth == null) {
			throw new InvalidRequestException("A start month is required");
		}
		LocalDate firstOfMonth = startMonth.withDayOfMonth(1);
		if (YearMonth.from(firstOfMonth).isBefore(YearMonth.from(workingDayService.today()))) {
			throw new InvalidRequestException("The start month cannot be before the current month");
		}
		if (note != null && note.trim().length() > 255) {
			throw new InvalidRequestException("The note cannot be longer than 255 characters");
		}
		StaffLoan loan = loanRepository.save(new StaffLoan(staff, type, principal.setScale(2, RoundingMode.UNNECESSARY),
				installment.setScale(2, RoundingMode.UNNECESSARY), firstOfMonth, note == null || note.isBlank() ? null : note.trim()));
		auditLogService.record("StaffLoan", loan.getId(), "CREATE", null, loanAudit(loan));
		return loan;
	}

	public List<StaffLoan> list(Long staffProfileId, StaffLoanStatus status) {
		if (staffProfileId != null) {
			return status == null ? loanRepository.findByStaffProfileIdOrderByIdDesc(staffProfileId)
					: loanRepository.findByStaffProfileIdAndStatusOrderByIdDesc(staffProfileId, status);
		}
		return status == null ? loanRepository.findAllByOrderByIdDesc() : loanRepository.findByStatusOrderByIdDesc(status);
	}

	public java.util.Optional<StaffLoan> find(Long id) {
		return loanRepository.findById(id);
	}

	public List<StaffLoan> listActive() {
		return list(null, StaffLoanStatus.ACTIVE);
	}

	public List<StaffLoanRecovery> recoveriesOf(StaffLoan loan) {
		return recoveryRepository.findByLoanIdOrderByRecoveryMonthAscIdAsc(loan.getId());
	}

	@Transactional
	public StaffLoan cancel(StaffLoan loan) {
		StaffLoan current = reload(loan);
		StaffLoanStatus before = current.getStatus();
		current.cancel();
		StaffLoan saved = loanRepository.save(current);
		auditLogService.record("StaffLoan", saved.getId(), "CANCEL", before, StaffLoanStatus.CANCELLED);
		return saved;
	}

	/** Closes a loan that is written off or settled outside payroll; the note says which. */
	@Transactional
	public StaffLoan close(StaffLoan loan, String note) {
		StaffLoan current = reload(loan);
		Map<String, Object> before = loanAudit(current);
		current.close(note);
		StaffLoan saved = loanRepository.save(current);
		auditLogService.record("StaffLoan", saved.getId(), "CLOSE", before, loanAudit(saved));
		return saved;
	}

	/**
	 * The loans payroll should recover from in {@code month}: ACTIVE loans that have started, plus (on a correction) loans
	 * the superseded run recovered from that have since been closed (by full recovery or manually), whose balance is computed as if that run's recoveries were undone.
	 */
	public List<Due> installmentsDue(Long staffProfileId, YearMonth month, PayrollRun supersedes) {
		Map<Long, BigDecimal> reversible = new HashMap<>();
		if (supersedes != null) {
			for (StaffLoanRecovery recovery : recoveryRepository.findByPayrollRunId(supersedes.getId())) {
				reversible.merge(recovery.getLoan().getId(), recovery.getAmount(), BigDecimal::add);
			}
		}
		List<StaffLoan> candidates = new ArrayList<>(
				loanRepository.findByStaffProfileIdAndStatusOrderByIdAsc(staffProfileId, StaffLoanStatus.ACTIVE));
		for (Long loanId : reversible.keySet()) {
			loanRepository.findById(loanId).ifPresent(loan -> {
				if (loan.getStaffProfile().getId().equals(staffProfileId) && !candidates.contains(loan)
						&& loan.getStatus() == StaffLoanStatus.CLOSED) {
					candidates.add(loan);
				}
			});
		}
		candidates.sort(java.util.Comparator.comparing(StaffLoan::getId));
		List<Due> due = new ArrayList<>();
		for (StaffLoan loan : candidates) {
			if (YearMonth.from(loan.getStartMonth()).isAfter(month)) {
				continue;
			}
			BigDecimal outstanding = loan.outstanding().add(reversible.getOrDefault(loan.getId(), BigDecimal.ZERO));
			if (outstanding.signum() <= 0) {
				continue;
			}
			boolean limited = outstanding.compareTo(loan.getMonthlyInstallment()) < 0;
			due.add(new Due(loan, limited ? outstanding : loan.getMonthlyInstallment(), limited));
		}
		return due;
	}

	/** Records one instalment taken by an approved run. Refuses when the loan is no longer recoverable by that amount. */
	@Transactional
	public void recover(PayrollRun run, Payslip payslip, Long loanId, BigDecimal amount) {
		if (amount.signum() <= 0) {
			return;
		}
		StaffLoan loan = loanRepository.findById(loanId)
				.orElseThrow(() -> new IllegalStateException("A loan on the payslip of " + payslip.getStaffName() + " no longer exists"));
		// A correction re-takes the instalment of a loan closed after the superseded run: its recovery was reversed, so it must be re-recorded.
		boolean retakenOnCorrection = run.getSupersedes() != null && loan.getStatus() == StaffLoanStatus.CLOSED;
		if (loan.getStatus() != StaffLoanStatus.ACTIVE && !retakenOnCorrection) {
			throw new IllegalStateException("The " + loan.getLoanType().name().toLowerCase() + " of " + payslip.getStaffName()
					+ " is no longer active - discard this draft and generate the run again");
		}
		if (amount.compareTo(loan.outstanding()) > 0) {
			throw new IllegalStateException("The loan recovery for " + payslip.getStaffName()
					+ " exceeds the outstanding balance - discard this draft and generate the run again");
		}
		loan.recover(amount);
		loanRepository.save(loan);
		recoveryRepository.save(new StaffLoanRecovery(loan, run, payslip, amount, run.period().atDay(1)));
		auditLogService.record("StaffLoan", loan.getId(), "RECOVER", null,
				Map.of("payrollRunId", run.getId(), "amount", amount, "outstanding", loan.outstanding()));
	}

	/** Undoes every recovery of a superseded run. Idempotent: the recovery rows are deleted, so a second call finds none. */
	@Transactional
	public int reverseRecoveries(PayrollRun superseded) {
		List<StaffLoanRecovery> recoveries = recoveryRepository.findByPayrollRunId(superseded.getId());
		for (StaffLoanRecovery recovery : recoveries) {
			StaffLoan loan = recovery.getLoan();
			loan.reverseRecovery(recovery.getAmount());
			loanRepository.save(loan);
			auditLogService.record("StaffLoan", loan.getId(), "REVERSE_RECOVERY", null,
					Map.of("payrollRunId", superseded.getId(), "amount", recovery.getAmount(), "outstanding", loan.outstanding()));
		}
		recoveryRepository.deleteAll(recoveries);
		recoveryRepository.flush();
		return recoveries.size();
	}

	private StaffLoan reload(StaffLoan loan) {
		return loanRepository.findById(loan.getId()).orElseThrow(() -> new IllegalStateException("The loan no longer exists"));
	}

	private static void requireMoney(BigDecimal value, String name) {
		if (value == null || value.signum() <= 0) {
			throw new InvalidRequestException(name + " must be greater than zero");
		}
		if (value.stripTrailingZeros().scale() > 2) {
			throw new InvalidRequestException(name + " cannot have more than 2 decimal places");
		}
		if (value.compareTo(new BigDecimal("9999999999.99")) > 0) {
			throw new InvalidRequestException(name + " is too large");
		}
	}

	private static Map<String, Object> loanAudit(StaffLoan loan) {
		Map<String, Object> audit = new LinkedHashMap<>();
		audit.put("staffProfileId", loan.getStaffProfile().getId());
		audit.put("type", loan.getLoanType());
		audit.put("principal", loan.getPrincipal());
		audit.put("monthlyInstallment", loan.getMonthlyInstallment());
		audit.put("startMonth", loan.getStartMonth().toString());
		audit.put("status", loan.getStatus());
		audit.put("recovered", loan.getRecoveredAmount());
		audit.put("closeNote", loan.getCloseNote());
		return audit;
	}
}
