package com.operion.billing.expense;

import java.math.BigDecimal;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** The budgeted amount (ex-GST) for one category in one financial year. Operator-owned, platform-wide. */
@Getter
@Entity
@Table(name = "budget_lines")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class BudgetLine extends BaseEntity {

	@Column(name = "financial_year", nullable = false, length = 5, columnDefinition = "char(5)")
	private String financialYear;

	@ManyToOne(optional = false, fetch = FetchType.EAGER)
	@JoinColumn(name = "category_id")
	private ExpenseCategory category;

	@Column(nullable = false, precision = 12, scale = 2)
	private BigDecimal amount;

	@Column(length = 500)
	private String notes;

	@Version
	@Column(nullable = false)
	private Long version;

	public BudgetLine(String financialYear, ExpenseCategory category, BigDecimal amount, String notes) {
		this.financialYear = financialYear;
		this.category = category;
		this.amount = amount;
		this.notes = notes;
	}

	public void update(BigDecimal amount, String notes) {
		this.amount = amount;
		this.notes = notes;
	}
}
