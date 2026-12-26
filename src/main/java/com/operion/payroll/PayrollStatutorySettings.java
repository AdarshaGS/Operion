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
 * One effective-dated version of an organisation's statutory settings (PF, ESI, Professional Tax). All rates are unverified
 * defaults for convenience; the organisation's CA must confirm them before anything is enabled.
 */
@Getter
@Entity
@Table(name = "payroll_statutory_settings")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PayrollStatutorySettings extends TenantScopedEntity {

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	@Column(name = "pf_enabled", nullable = false)
	private boolean pfEnabled;

	@Column(name = "esi_enabled", nullable = false)
	private boolean esiEnabled;

	@Column(name = "pt_enabled", nullable = false)
	private boolean ptEnabled;

	@Column(name = "pf_employee_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal pfEmployeeRate;

	@Column(name = "pf_employer_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal pfEmployerRate;

	@Column(name = "pf_wage_ceiling", nullable = false, precision = 12, scale = 2)
	private BigDecimal pfWageCeiling;

	@Column(name = "pf_cap_at_ceiling", nullable = false)
	private boolean pfCapAtCeiling;

	@Column(name = "esi_employee_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal esiEmployeeRate;

	@Column(name = "esi_employer_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal esiEmployerRate;

	@Column(name = "esi_wage_threshold", nullable = false, precision = 12, scale = 2)
	private BigDecimal esiWageThreshold;

	@Column(name = "pt_state", length = 50)
	private String ptState;

	@Version
	private Long version;

	public PayrollStatutorySettings(LocalDate effectiveFrom) {
		this.effectiveFrom = effectiveFrom;
	}

	public void apply(StatutoryCalculator.Settings s) {
		this.pfEnabled = s.pfEnabled();
		this.esiEnabled = s.esiEnabled();
		this.ptEnabled = s.ptEnabled();
		this.pfEmployeeRate = s.pfEmployeeRate();
		this.pfEmployerRate = s.pfEmployerRate();
		this.pfWageCeiling = s.pfWageCeiling();
		this.pfCapAtCeiling = s.pfCapAtCeiling();
		this.esiEmployeeRate = s.esiEmployeeRate();
		this.esiEmployerRate = s.esiEmployerRate();
		this.esiWageThreshold = s.esiWageThreshold();
		this.ptState = s.ptState();
	}

	public StatutoryCalculator.Settings toSettings() {
		return new StatutoryCalculator.Settings(pfEnabled, esiEnabled, ptEnabled, pfEmployeeRate, pfEmployerRate, pfWageCeiling,
				pfCapAtCeiling, esiEmployeeRate, esiEmployerRate, esiWageThreshold, ptState);
	}
}
