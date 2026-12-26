package com.operion.billing.expense;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** An operator-owned cost category (platform-wide, no organisation). Never hard-deleted: deactivated instead, as expenses reference it. */
@Getter
@Entity
@Table(name = "expense_categories")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class ExpenseCategory extends BaseEntity {

	@Column(nullable = false, length = 100)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(name = "cost_type", nullable = false, length = 20)
	private CostType costType;

	@Column(name = "sort_order", nullable = false)
	private int sortOrder;

	@Column(nullable = false)
	private boolean active = true;

	@Version
	@Column(nullable = false)
	private Long version;

	public ExpenseCategory(String name, CostType costType, int sortOrder) {
		this.name = name;
		this.costType = costType;
		this.sortOrder = sortOrder;
	}

	public void update(String name, CostType costType, int sortOrder, boolean active) {
		this.name = name;
		this.costType = costType;
		this.sortOrder = sortOrder;
		this.active = active;
	}
}
