package com.operion.payroll;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import com.operion.hr.StaffProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One staff member's pay for one run. Identity fields are snapshotted at generation so the
 * payslip stays accurate after a rename, transfer or designation change. Totals are stored
 * (recomputed from the lines on every draft change) rather than derived on read, so a
 * finalized payslip is a fixed record. Lines live in PayslipLine (FK only).
 */
@Getter
@Entity
@Table(name = "payslips")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Payslip extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "payroll_run_id")
	private PayrollRun payrollRun;

	@ManyToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@Column(name = "employee_code", nullable = false)
	private String employeeCode;

	@Column(name = "staff_name", nullable = false)
	private String staffName;

	@Column(name = "designation_name")
	private String designationName;

	@Column(name = "department_name")
	private String departmentName;

	@Column(name = "is_teacher", nullable = false)
	private boolean teacher;

	@Column(name = "basic_amount", nullable = false, precision = 14, scale = 2)
	private BigDecimal basicAmount;

	@Column(name = "gross_earnings", nullable = false, precision = 14, scale = 2)
	private BigDecimal grossEarnings;

	@Column(name = "total_deductions", nullable = false, precision = 14, scale = 2)
	private BigDecimal totalDeductions;

	@Column(name = "net_pay", nullable = false, precision = 14, scale = 2)
	private BigDecimal netPay;

	/** Days in the pay month; null on payslips generated before proration existed (treated as a full month). */
	@Column(name = "calendar_days")
	private Integer calendarDays;

	/** Days paid (joining/leaving proration); less than calendarDays means the lines are prorated. */
	@Column(name = "payable_days", precision = 5, scale = 1)
	private BigDecimal payableDays;

	/** Loss-of-pay days already taken off payableDays; null on payslips generated before Phase 5 (treated as 0). */
	@Column(name = "unpaid_days", precision = 5, scale = 1)
	private BigDecimal unpaidDays;

	/** AUTO (from approved unpaid leave and staff attendance) or MANUAL (an admin override on a draft). */
	@Enumerated(EnumType.STRING)
	@Column(name = "unpaid_days_source", length = 20)
	private UnpaidDaysSource unpaidDaysSource;

	@Column(name = "unpaid_days_note")
	private String unpaidDaysNote;

	@Enumerated(EnumType.STRING)
	@Column(name = "payment_status", nullable = false, length = 20)
	private PaymentStatus paymentStatus = PaymentStatus.UNPAID;

	@Column(name = "paid_on")
	private LocalDate paidOn;

	@Enumerated(EnumType.STRING)
	@Column(name = "payment_mode", length = 20)
	private PaymentMode paymentMode;

	@Column(name = "payment_reference", length = 100)
	private String paymentReference;

	@Column(name = "paid_by")
	private Long paidBy;

	@Column(name = "paid_at")
	private Instant paidAt;

	/** Correction runs only: what was already paid on the payslip this one replaces (net, date, reference). */
	@Column(name = "previously_paid_amount", precision = 12, scale = 2)
	private BigDecimal previouslyPaidAmount;

	@Column(name = "previously_paid_on")
	private LocalDate previouslyPaidOn;

	@Column(name = "previously_paid_reference", length = 100)
	private String previouslyPaidReference;

	/** Sum of the ARREARS lines (salary revision arrears, see {@link ArrearsCalculator}); 0 when none. */
	@Column(name = "arrears_amount", nullable = false, precision = 14, scale = 2)
	private BigDecimal arrearsAmount = BigDecimal.ZERO;

	/** Set when arrears were due but netted negative, so none were paid (recovery is not supported). */
	@Column(name = "arrears_warning")
	private String arrearsWarning;

	/** Employer contributions are information only: they are not lines and never touch gross, deductions or net pay. Null when not applicable. */
	@Column(name = "employer_pf", precision = 12, scale = 2)
	private BigDecimal employerPf;

	@Column(name = "employer_esi", precision = 12, scale = 2)
	private BigDecimal employerEsi;

	/** The wage the PF contribution was computed on (after the ceiling), null when PF did not apply. */
	@Column(name = "pf_wage", precision = 12, scale = 2)
	private BigDecimal pfWage;

	/** The wage the ESI contribution was computed on, null when ESI did not apply. */
	@Column(name = "esi_wage", precision = 12, scale = 2)
	private BigDecimal esiWage;

	/** TDS working: the projected tax for the whole financial year as of this payslip, null when TDS did not apply. */
	@Column(name = "tds_projected_annual_tax", precision = 12, scale = 2)
	private BigDecimal tdsProjectedAnnualTax;

	/** TDS working: TDS deducted on earlier finalized payslips of the financial year, null when TDS did not apply. */
	@Column(name = "tds_ytd_before", precision = 12, scale = 2)
	private BigDecimal tdsYtdBefore;

	public Payslip(PayrollRun payrollRun, StaffProfile staffProfile, String staffName, boolean teacher,
			BigDecimal basicAmount) {
		this.payrollRun = payrollRun;
		this.staffProfile = staffProfile;
		this.employeeCode = staffProfile.getEmployeeCode();
		this.staffName = staffName;
		this.designationName = staffProfile.getDesignation().getName();
		this.departmentName = staffProfile.getDepartment() == null ? null : staffProfile.getDepartment().getName();
		this.teacher = teacher;
		this.basicAmount = basicAmount;
		applyTotals(basicAmount, BigDecimal.ZERO);
	}

	public void applyDays(int calendarDays, BigDecimal payableDays) {
		this.calendarDays = calendarDays;
		this.payableDays = payableDays;
	}

	public void applyUnpaid(BigDecimal unpaidDays, UnpaidDaysSource source, String note) {
		this.unpaidDays = unpaidDays;
		this.unpaidDaysSource = source;
		this.unpaidDaysNote = note;
	}

	public void applyStatutory(BigDecimal pfWage, BigDecimal employerPf, BigDecimal esiWage, BigDecimal employerEsi) {
		this.pfWage = pfWage;
		this.employerPf = employerPf;
		this.esiWage = esiWage;
		this.employerEsi = employerEsi;
	}

	public void applyTds(BigDecimal projectedAnnualTax, BigDecimal ytdBefore) {
		this.tdsProjectedAnnualTax = projectedAnnualTax;
		this.tdsYtdBefore = ytdBefore;
	}

	public void applyArrears(BigDecimal arrearsAmount, String warning) {
		this.arrearsAmount = arrearsAmount;
		this.arrearsWarning = warning;
	}

	/** gross includes basic; net = gross - deductions. */
	public void applyTotals(BigDecimal grossEarnings, BigDecimal totalDeductions) {
		this.grossEarnings = grossEarnings;
		this.totalDeductions = totalDeductions;
		this.netPay = grossEarnings.subtract(totalDeductions);
	}

	public void markPaid(LocalDate paidOn, PaymentMode mode, String reference, Long actorId) {
		this.paymentStatus = PaymentStatus.PAID;
		this.paidOn = paidOn;
		this.paymentMode = mode;
		this.paymentReference = reference;
		this.paidBy = actorId;
		this.paidAt = Instant.now();
	}

	public void markUnpaid() {
		this.paymentStatus = PaymentStatus.UNPAID;
		this.paidOn = null;
		this.paymentMode = null;
		this.paymentReference = null;
		this.paidBy = null;
		this.paidAt = null;
	}

	public boolean isPaid() {
		return paymentStatus == PaymentStatus.PAID;
	}

	/** Net pay still to be paid: 0 once paid; otherwise net minus anything already paid on the replaced payslip (negative = overpaid). */
	public BigDecimal outstandingAmount() {
		if (isPaid()) {
			return BigDecimal.ZERO;
		}
		return netPay.subtract(previouslyPaidAmount == null ? BigDecimal.ZERO : previouslyPaidAmount);
	}

	/** Amount overpaid against this (corrected) net pay, to be recovered outside the system; null when none. */
	public BigDecimal recoverAmount() {
		if (previouslyPaidAmount == null || previouslyPaidAmount.compareTo(netPay) <= 0) {
			return null;
		}
		return previouslyPaidAmount.subtract(netPay);
	}

	/**
	 * A correction run's payslip takes over the payment already made on the payslip it replaces. The old net/date/
	 * reference are kept as "previously paid"; the payslip stays PAID (with the old details) unless the corrected net
	 * is higher, in which case it is UNPAID and only the difference is outstanding.
	 */
	public void settleAgainst(Payslip paidOriginal) {
		BigDecimal alreadyPaid = paidOriginal.totalPaidSoFar();
		if (alreadyPaid.signum() <= 0) {
			return;
		}
		this.previouslyPaidAmount = alreadyPaid;
		if (paidOriginal.isPaid()) {
			this.previouslyPaidOn = paidOriginal.paidOn;
			this.previouslyPaidReference = paidOriginal.paymentReference;
		}
		else {
			this.previouslyPaidOn = paidOriginal.previouslyPaidOn;
			this.previouslyPaidReference = paidOriginal.previouslyPaidReference;
		}
		if (netPay.compareTo(alreadyPaid) > 0) {
			markUnpaid();
			return;
		}
		if (paidOriginal.isPaid()) {
			this.paymentStatus = paidOriginal.paymentStatus;
			this.paidOn = paidOriginal.paidOn;
			this.paymentMode = paidOriginal.paymentMode;
			this.paymentReference = paidOriginal.paymentReference;
			this.paidBy = paidOriginal.paidBy;
			this.paidAt = paidOriginal.paidAt;
		}
		else {
			// The earlier payments already cover this net: settled, with the mode and actor of the earlier payment unknown here.
			this.paymentStatus = PaymentStatus.PAID;
			this.paidOn = previouslyPaidOn;
			this.paymentMode = null;
			this.paymentReference = previouslyPaidReference;
			this.paidBy = null;
			this.paidAt = null;
		}
	}

	/**
	 * Everything paid out so far against this payslip's salary month: for a PAID payslip its net (or the larger amount it
	 * was settled against, when it was overpaid); for an UNPAID correction the amount it carries from earlier payslips; else 0.
	 */
	public BigDecimal totalPaidSoFar() {
		BigDecimal carried = previouslyPaidAmount == null ? BigDecimal.ZERO : previouslyPaidAmount;
		return isPaid() ? netPay.max(carried) : carried;
	}
}
