package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One effective-dated version of an organisation's TDS settings. Every number is an unverified default until the CA confirms it.
 */
@Getter
@Entity
@Table(name = "tds_settings")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TdsSettings extends TenantScopedEntity {

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	/** The 1 April the slabs of this version belong to. */
	@Column(name = "financial_year_start", nullable = false)
	private LocalDate financialYearStart;

	@Column(name = "tds_enabled", nullable = false)
	private boolean tdsEnabled;

	@Column(name = "new_regime_standard_deduction", nullable = false, precision = 12, scale = 2)
	private BigDecimal newRegimeStandardDeduction;

	@Column(name = "old_regime_standard_deduction", nullable = false, precision = 12, scale = 2)
	private BigDecimal oldRegimeStandardDeduction;

	@Column(name = "rebate_87a_new_limit", nullable = false, precision = 12, scale = 2)
	private BigDecimal rebate87aNewLimit;

	@Column(name = "rebate_87a_new_max", nullable = false, precision = 12, scale = 2)
	private BigDecimal rebate87aNewMax;

	@Column(name = "rebate_87a_old_limit", nullable = false, precision = 12, scale = 2)
	private BigDecimal rebate87aOldLimit;

	@Column(name = "rebate_87a_old_max", nullable = false, precision = 12, scale = 2)
	private BigDecimal rebate87aOldMax;

	@Column(name = "cess_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal cessRate;

	@Column(name = "no_pan_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal noPanRate;

	@Version
	private Long version;

	public TdsSettings(LocalDate effectiveFrom, LocalDate financialYearStart) {
		this.effectiveFrom = effectiveFrom;
		this.financialYearStart = financialYearStart;
	}

	public void apply(TdsCalculator.Settings s) {
		this.tdsEnabled = s.enabled();
		this.newRegimeStandardDeduction = s.newRegimeStandardDeduction();
		this.oldRegimeStandardDeduction = s.oldRegimeStandardDeduction();
		this.rebate87aNewLimit = s.rebate87aNewLimit();
		this.rebate87aNewMax = s.rebate87aNewMax();
		this.rebate87aOldLimit = s.rebate87aOldLimit();
		this.rebate87aOldMax = s.rebate87aOldMax();
		this.cessRate = s.cessRate();
		this.noPanRate = s.noPanRate();
	}

	public TdsCalculator.Settings toSettings() {
		return new TdsCalculator.Settings(tdsEnabled, newRegimeStandardDeduction, oldRegimeStandardDeduction, rebate87aNewLimit,
				rebate87aNewMax, rebate87aOldLimit, rebate87aOldMax, cessRate, noPanRate);
	}
}
