package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.StatutoryCalculator;
import com.operion.payroll.StatutorySettingsService;

/** effectiveFrom is null when the organisation has never saved settings (everything off, default rates). Every rate is an unverified default. */
public record StatutorySettingsResponse(LocalDate effectiveFrom, boolean pfEnabled, boolean esiEnabled, boolean ptEnabled,
		BigDecimal pfEmployeeRate, BigDecimal pfEmployerRate, BigDecimal pfWageCeiling, boolean pfCapAtCeiling,
		BigDecimal esiEmployeeRate, BigDecimal esiEmployerRate, BigDecimal esiWageThreshold, String ptState,
		boolean ptSlabsConfigured, List<String> defaultStates, List<LocalDate> versions) {

	public static StatutorySettingsResponse from(StatutorySettingsService.Effective effective, List<String> defaultStates,
			List<LocalDate> versions) {
		StatutoryCalculator.Settings s = effective.settings();
		return new StatutorySettingsResponse(effective.effectiveFrom(), s.pfEnabled(), s.esiEnabled(), s.ptEnabled(), s.pfEmployeeRate(),
				s.pfEmployerRate(), s.pfWageCeiling(), s.pfCapAtCeiling(), s.esiEmployeeRate(), s.esiEmployerRate(), s.esiWageThreshold(),
				s.ptState(), !effective.slabs().isEmpty(), defaultStates, versions);
	}
}
