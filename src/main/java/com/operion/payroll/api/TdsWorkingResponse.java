package com.operion.payroll.api;

import java.math.BigDecimal;
import java.util.List;

import com.operion.payroll.PayrollService;
import com.operion.payroll.TdsCalculator;

/**
 * "How was this calculated?": the TDS working of a payslip, recomputed from current data (see PayrollService.tdsWorking), plus what the
 * payslip actually deducted. Every rate and slab is an unverified default until the organisation's CA confirms it.
 */
public record TdsWorkingResponse(String regime, BigDecimal ytdTaxable, BigDecimal currentGross, BigDecimal futureGross,
		int monthsAfterCurrent, BigDecimal projectedIncome, BigDecimal standardDeduction, BigDecimal declaredDeductions,
		BigDecimal taxableIncome, List<BandResponse> bands, BigDecimal slabTax, BigDecimal rebate, BigDecimal cess,
		BigDecimal taxAfterCess, boolean noPanRuleApplied, BigDecimal annualTax, BigDecimal ytdTds, int monthsRemainingIncludingCurrent,
		BigDecimal monthlyTds, BigDecimal deducted, String warning) {

	public record BandResponse(BigDecimal minIncome, BigDecimal maxIncome, BigDecimal rate, BigDecimal incomeInBand, BigDecimal tax) {
	}

	public static TdsWorkingResponse from(PayrollService.TdsWorking working) {
		TdsCalculator.Result r = working.result();
		return new TdsWorkingResponse(r.regime().name(), r.ytdTaxable(), r.currentGross(), r.futureGross(), r.monthsAfterCurrent(),
				r.projectedIncome(), r.standardDeduction(), r.declaredDeductions(), r.taxableIncome(),
				r.bands().stream().map(b -> new BandResponse(b.minIncome(), b.maxIncome(), b.rate(), b.incomeInBand(), b.tax())).toList(),
				r.slabTax(), r.rebate(), r.cess(), r.taxAfterCess(), r.noPanRuleApplied(), r.annualTax(), r.ytdTds(),
				r.monthsRemainingIncludingCurrent(), r.monthlyTds(), working.deducted(), r.warning());
	}
}
