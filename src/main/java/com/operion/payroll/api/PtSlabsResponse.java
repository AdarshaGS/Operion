package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.StatutoryCalculator;

/** The latest slab set of the organisation's PT state (state is null until one is chosen). Built-in defaults are unverified. */
public record PtSlabsResponse(String state, LocalDate effectiveFrom, List<SlabResponse> slabs) {

	public record SlabResponse(BigDecimal minGross, BigDecimal maxGross, BigDecimal monthlyAmount, Integer monthOverride,
			BigDecimal monthOverrideAmount) {

		static SlabResponse from(StatutoryCalculator.Slab slab) {
			return new SlabResponse(slab.minGross(), slab.maxGross(), slab.monthlyAmount(), slab.monthOverride(), slab.monthOverrideAmount());
		}
	}

	public static PtSlabsResponse of(String state, LocalDate effectiveFrom, List<StatutoryCalculator.Slab> slabs) {
		return new PtSlabsResponse(state, effectiveFrom, slabs.stream().map(SlabResponse::from).toList());
	}
}
