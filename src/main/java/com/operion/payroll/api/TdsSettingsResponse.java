package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.TdsService;

/**
 * The TDS settings in force. effectiveFrom is null when none are saved yet: the numbers are then the built-in defaults, shown so
 * they can be reviewed and saved. Every number is an unverified default until the CA confirms it.
 */
public record TdsSettingsResponse(LocalDate effectiveFrom, LocalDate financialYearStart, boolean tdsEnabled,
		BigDecimal newRegimeStandardDeduction, BigDecimal oldRegimeStandardDeduction, BigDecimal rebate87aNewLimit,
		BigDecimal rebate87aNewMax, BigDecimal rebate87aOldLimit, BigDecimal rebate87aOldMax, BigDecimal cessRate, BigDecimal noPanRate,
		List<LocalDate> versions) {

	public static TdsSettingsResponse from(TdsService.Effective e, List<LocalDate> versions) {
		var s = e.settings();
		return new TdsSettingsResponse(e.effectiveFrom(), e.financialYearStart(), s.enabled(), s.newRegimeStandardDeduction(),
				s.oldRegimeStandardDeduction(), s.rebate87aNewLimit(), s.rebate87aNewMax(), s.rebate87aOldLimit(), s.rebate87aOldMax(),
				s.cessRate(), s.noPanRate(), versions);
	}
}
