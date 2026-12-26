package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantScopedEntity;
import com.operion.hr.StaffProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A staff member's compensation from effectiveFrom onward. Insert-only: a raise adds a new
 * row rather than editing this one, so past payroll stays explainable. The structure in force
 * on a date is the latest row with effectiveFrom on or before it. Its components live in
 * SalaryStructureLine (FK only, no owning collection - same convention as PurchaseOrderLine).
 */
@Getter
@Entity
@Table(name = "salary_structures")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SalaryStructure extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	@Column(name = "basic_amount", nullable = false, precision = 14, scale = 2)
	private BigDecimal basicAmount;

	/** First of the month arrears are owed from (the revision's effective month); null when the revision carries no arrears. */
	@Column(name = "arrears_from_month")
	private LocalDate arrearsFromMonth;

	/** The payroll run that paid the arrears; null while unpaid. Moves to the correction run when that run is superseded. */
	@Column(name = "arrears_settled_run_id")
	private Long arrearsSettledRunId;

	public SalaryStructure(StaffProfile staffProfile, LocalDate effectiveFrom, BigDecimal basicAmount) {
		if (effectiveFrom == null) {
			throw new InvalidRequestException("Effective-from date is required");
		}
		if (basicAmount == null || basicAmount.signum() <= 0) {
			throw new InvalidRequestException("Basic amount must be greater than zero");
		}
		if (basicAmount.stripTrailingZeros().scale() > 2) {
			throw new InvalidRequestException("Basic amount cannot have more than 2 decimal places");
		}
		this.staffProfile = staffProfile;
		this.effectiveFrom = effectiveFrom;
		this.basicAmount = basicAmount;
	}

	public void requestArrears(LocalDate firstOfMonth) {
		this.arrearsFromMonth = firstOfMonth;
		this.arrearsSettledRunId = null;
	}

	public void settleArrears(Long runId) {
		this.arrearsSettledRunId = runId;
	}
}
