package com.operion.payroll;

import java.math.BigDecimal;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantScopedEntity;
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

/** A snapshotted earning or deduction - label and type are copied, not linked to the component. */
@Getter
@Entity
@Table(name = "payslip_lines")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PayslipLine extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "payslip_id")
	private Payslip payslip;

	@Column(nullable = false)
	private String label;

	@Enumerated(EnumType.STRING)
	@Column(name = "line_type", nullable = false, length = 20)
	private ComponentType type;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private PayslipLineSource source;

	@Column(nullable = false, precision = 14, scale = 2)
	private BigDecimal amount;

	/** Set on LOAN lines only: the loan this line recovers. */
	@Column(name = "staff_loan_id")
	private Long staffLoanId;

	/** Set on ARREARS lines: the per-month breakdown, e.g. "Apr 2026: 1,200.00; May 2026: 1,200.00". */
	@Column(length = 500)
	private String note;

	/** Set on ARREARS lines: the salary structure revision this line pays arrears for. */
	@Column(name = "salary_structure_id")
	private Long salaryStructureId;

	/**
	 * Set on ARREARS lines: the part of the arrears that is basic pay (counts towards the PF wage). Null on lines created before
	 * this was recorded; the statutory calculation then falls back to the whole amount.
	 */
	@Column(name = "basic_share", precision = 12, scale = 2)
	private BigDecimal basicShare;

	public PayslipLine(Payslip payslip, String label, ComponentType type, PayslipLineSource source, BigDecimal amount) {
		if (label == null || label.isBlank()) {
			throw new InvalidRequestException("Line label is required");
		}
		if (amount == null || amount.signum() < 0) {
			throw new InvalidRequestException("Line amount must be zero or more");
		}
		this.payslip = payslip;
		this.label = label.trim();
		this.type = type;
		this.source = source;
		this.amount = amount;
	}

	public static PayslipLine arrears(Payslip payslip, String label, BigDecimal amount, String note, Long salaryStructureId,
			BigDecimal basicShare) {
		PayslipLine line = new PayslipLine(payslip, label, ComponentType.EARNING, PayslipLineSource.ARREARS, amount);
		line.basicShare = basicShare;
		line.note = note;
		line.salaryStructureId = salaryStructureId;
		return line;
	}

	public static PayslipLine tds(Payslip payslip, String label, BigDecimal amount) {
		return new PayslipLine(payslip, label, ComponentType.DEDUCTION, PayslipLineSource.TDS, amount);
	}

	public static PayslipLine statutory(Payslip payslip, String label, BigDecimal amount) {
		return new PayslipLine(payslip, label, ComponentType.DEDUCTION, PayslipLineSource.STATUTORY, amount);
	}

	public static PayslipLine loanRecovery(Payslip payslip, String label, BigDecimal amount, Long staffLoanId) {
		PayslipLine line = new PayslipLine(payslip, label, ComponentType.DEDUCTION, PayslipLineSource.LOAN, amount);
		line.staffLoanId = staffLoanId;
		return line;
	}
}
