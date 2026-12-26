package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Saves one effective-dated version (the date must be the 1st of a month); an existing version with that date is replaced. */
public record SaveStatutorySettingsRequest(@NotNull LocalDate effectiveFrom, boolean pfEnabled, boolean esiEnabled, boolean ptEnabled,
		@NotNull BigDecimal pfEmployeeRate, @NotNull BigDecimal pfEmployerRate, @NotNull BigDecimal pfWageCeiling, boolean pfCapAtCeiling,
		@NotNull BigDecimal esiEmployeeRate, @NotNull BigDecimal esiEmployerRate, @NotNull BigDecimal esiWageThreshold,
		@Size(max = 50) String ptState) {
}
