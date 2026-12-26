package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Replaces the slab set of the organisation's PT state that takes effect on effectiveFrom (the 1st of a month). maxGross is inclusive; null means no limit. */
public record PtSlabsRequest(@NotNull LocalDate effectiveFrom, @NotNull @Size(max = 50) @Valid List<SlabInput> slabs) {

	public record SlabInput(@NotNull BigDecimal minGross, BigDecimal maxGross, @NotNull BigDecimal monthlyAmount, Integer monthOverride,
			BigDecimal monthOverrideAmount) {
	}
}
