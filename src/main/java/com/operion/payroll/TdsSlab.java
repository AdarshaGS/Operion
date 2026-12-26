package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One income-tax slab of a regime (NEW or OLD) for one financial year; see {@link TdsCalculator} for how bands are applied. */
@Getter
@Entity
@Table(name = "tds_slabs")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TdsSlab extends TenantScopedEntity {

	@Column(name = "financial_year_start", nullable = false)
	private LocalDate financialYearStart;

	@Column(nullable = false, length = 10)
	private String regime;

	@Column(name = "min_income", nullable = false, precision = 14, scale = 2)
	private BigDecimal minIncome;

	@Column(name = "max_income", precision = 14, scale = 2)
	private BigDecimal maxIncome;

	@Column(nullable = false, precision = 5, scale = 2)
	private BigDecimal rate;

	public TdsSlab(LocalDate financialYearStart, TdsCalculator.Regime regime, TdsCalculator.Slab slab) {
		this.financialYearStart = financialYearStart;
		this.regime = regime.name();
		this.minIncome = slab.minIncome();
		this.maxIncome = slab.maxIncome();
		this.rate = slab.rate();
	}

	public TdsCalculator.Slab toSlab() {
		return new TdsCalculator.Slab(minIncome, maxIncome, rate);
	}
}
