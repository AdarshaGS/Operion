package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One instalment recovered through an approved payroll run. Deleted again if a correction supersedes that run. */
@Getter
@Entity
@Table(name = "staff_loan_recoveries")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffLoanRecovery extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "loan_id")
	private StaffLoan loan;

	@ManyToOne(optional = false)
	@JoinColumn(name = "payroll_run_id")
	private PayrollRun payrollRun;

	@ManyToOne(optional = false)
	@JoinColumn(name = "payslip_id")
	private Payslip payslip;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal amount;

	@Column(name = "recovery_month", nullable = false)
	private LocalDate recoveryMonth;

	public StaffLoanRecovery(StaffLoan loan, PayrollRun payrollRun, Payslip payslip, BigDecimal amount,
			LocalDate recoveryMonth) {
		this.loan = loan;
		this.payrollRun = payrollRun;
		this.payslip = payslip;
		this.amount = amount;
		this.recoveryMonth = recoveryMonth;
	}
}
