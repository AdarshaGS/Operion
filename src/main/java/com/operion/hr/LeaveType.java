package com.operion.hr;

import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Org-scoped lookup (Casual/Sick/Earned), same pattern as FeeCategory. */
@Getter
@Entity
@Table(name = "leave_types")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LeaveType extends TenantScopedEntity {

	@Column(nullable = false)
	private String code;

	@Column(nullable = false)
	private String name;

	/** Nullable - informational default used when allocating a LeaveBalance. */
	@Column(name = "default_annual_days")
	private Double defaultAnnualDays;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private LeaveTypeStatus status;

	/** Unpaid leave (loss of pay): approved days of this type are deducted from salary by payroll (Phase 5). */
	@Column(name = "is_unpaid", nullable = false)
	private boolean unpaid;

	@Enumerated(EnumType.STRING)
	@Column(name = "credit_method", nullable = false, length = 20)
	private LeaveCreditMethod creditMethod = LeaveCreditMethod.YEARLY;

	/** The next three are set only for MONTHLY types - see LeaveCreditSettings. */
	@Column(name = "monthly_days")
	private Double monthlyDays;

	@Column(name = "credit_from")
	private LocalDate creditFrom;

	@Column(name = "max_balance")
	private Double maxBalance;

	public LeaveType(String code, String name, Double defaultAnnualDays) {
		this(code, name, defaultAnnualDays, false);
	}

	public LeaveType(String code, String name, Double defaultAnnualDays, boolean unpaid) {
		this.code = code;
		this.name = name;
		this.defaultAnnualDays = defaultAnnualDays;
		this.unpaid = unpaid;
		this.status = LeaveTypeStatus.ACTIVE;
	}

	/** Code stays fixed after creation (it is the identifier operators and imports refer to); name and default days are editable. */
	public void update(String name, Double defaultAnnualDays) {
		this.name = name;
		this.defaultAnnualDays = defaultAnnualDays;
	}

	/** A monthly type has no yearly default, so applying default days never gives its whole year at once. */
	public void creditBy(LeaveCreditSettings settings) {
		this.creditMethod = settings.method();
		this.monthlyDays = settings.monthlyDays();
		this.creditFrom = settings.creditFrom();
		this.maxBalance = settings.maxBalance();
		if (isCreditedMonthly()) {
			this.defaultAnnualDays = null;
		}
	}

	public boolean isCreditedMonthly() {
		return creditMethod == LeaveCreditMethod.MONTHLY;
	}

	/** No longer offered, but kept because allocations or leave requests refer to it. */
	public void retire() {
		this.status = LeaveTypeStatus.INACTIVE;
	}

	public void restore() {
		this.status = LeaveTypeStatus.ACTIVE;
	}

	public void update(String name, Double defaultAnnualDays, boolean unpaid) {
		update(name, defaultAnnualDays);
		this.unpaid = unpaid;
	}
}
