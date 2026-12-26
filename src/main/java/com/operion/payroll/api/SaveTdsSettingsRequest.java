package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

/**
 * Saves one effective-dated version of the TDS settings (the date must be the 1st of a month); an existing version with that date is
 * replaced. Every number is an unverified default until the organisation's CA confirms it.
 */
public record SaveTdsSettingsRequest(@NotNull LocalDate effectiveFrom, boolean tdsEnabled, @NotNull BigDecimal newRegimeStandardDeduction,
		@NotNull BigDecimal oldRegimeStandardDeduction, @NotNull BigDecimal rebate87aNewLimit, @NotNull BigDecimal rebate87aNewMax,
		@NotNull BigDecimal rebate87aOldLimit, @NotNull BigDecimal rebate87aOldMax, @NotNull BigDecimal cessRate,
		@NotNull BigDecimal noPanRate) {
}
