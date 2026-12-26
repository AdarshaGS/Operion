package com.operion.payroll.api;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Replaces the slabs of one regime (NEW or OLD) for the financial year that starts on 1 April of financialYear. maxIncome is an
 * inclusive upper limit; null means no limit. The rate is a percentage.
 */
public record TdsSlabsRequest(@NotNull Integer financialYear, @NotNull String regime, @NotNull @Size(max = 50) @Valid List<SlabInput> slabs) {

	public record SlabInput(@NotNull BigDecimal minIncome, BigDecimal maxIncome, @NotNull BigDecimal rate) {
	}
}
