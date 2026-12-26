package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.TdsCalculator;

/**
 * The slabs of one regime for a financial year. saved is false when the organisation has none yet and the unverified built-in
 * defaults are shown; slabsFromYear is the financial year the slabs actually come from (an earlier year is used when the requested
 * year has none).
 */
public record TdsSlabsResponse(LocalDate financialYearStart, String regime, boolean saved, LocalDate slabsFromYear,
		List<SlabResponse> slabs) {

	public record SlabResponse(BigDecimal minIncome, BigDecimal maxIncome, BigDecimal rate) {
	}

	public static TdsSlabsResponse of(LocalDate financialYearStart, String regime, boolean saved, LocalDate slabsFromYear,
			List<TdsCalculator.Slab> slabs) {
		return new TdsSlabsResponse(financialYearStart, regime, saved, slabsFromYear,
				slabs.stream().map(s -> new SlabResponse(s.minIncome(), s.maxIncome(), s.rate())).toList());
	}
}
