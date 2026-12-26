package com.operion.payroll.api;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.InvalidRequestException;
import com.operion.payroll.TdsCalculator;
import com.operion.payroll.TdsCalculator.Regime;
import com.operion.payroll.TdsService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * TDS settings and income-tax slabs. They change what every payslip deducts, so changing them needs PAYROLL_MANAGE (same as the PF/ESI/PT
 * settings); reading needs PAYROLL_VIEW. Every number is an unverified default until the organisation's CA confirms it.
 */
@RestController
@RequestMapping("/api/v1/payroll")
public class TdsController {

	private final TdsService tdsService;

	public TdsController(TdsService tdsService) {
		this.tdsService = tdsService;
	}

	/** The version in force on {@code asOf} (default: the latest version saved). */
	@GetMapping("/tds-settings")
	@RequirePermission("PAYROLL_VIEW")
	public TdsSettingsResponse getSettings(@RequestParam(name = "asOf", required = false) String asOfDate) {
		LocalDate asOf = PayrollRequestParams.asOf(asOfDate);
		return TdsSettingsResponse.from(tdsService.effectiveAt(asOf == null ? LocalDate.of(9999, 12, 1) : asOf), tdsService.versions());
	}

	@PutMapping("/tds-settings")
	@RequirePermission("PAYROLL_MANAGE")
	public TdsSettingsResponse saveSettings(@Valid @RequestBody SaveTdsSettingsRequest r) {
		TdsCalculator.Settings settings = new TdsCalculator.Settings(r.tdsEnabled(), r.newRegimeStandardDeduction(),
				r.oldRegimeStandardDeduction(), r.rebate87aNewLimit(), r.rebate87aNewMax(), r.rebate87aOldLimit(), r.rebate87aOldMax(),
				r.cessRate(), r.noPanRate());
		return TdsSettingsResponse.from(tdsService.save(r.effectiveFrom(), settings), tdsService.versions());
	}

	/** financialYear is the calendar year in which the financial year starts (2026 = April 2026 to March 2027); default: the current one. */
	@GetMapping("/tds-slabs")
	@RequirePermission("PAYROLL_VIEW")
	public TdsSlabsResponse getSlabs(@RequestParam(required = false) Integer financialYear, @RequestParam(defaultValue = "NEW") String regime) {
		Regime parsed = parseRegime(regime);
		LocalDate year = financialYear == null ? TdsCalculator.financialYearStart(YearMonth.now())
				: LocalDate.of(PayrollRequestParams.financialYear(financialYear), 4, 1);
		LocalDate from = tdsService.slabsYear(year, parsed);
		List<TdsCalculator.Slab> slabs = tdsService.slabsOrDefaults(year, parsed);
		return TdsSlabsResponse.of(year, parsed.name(), from != null, from, slabs);
	}

	@PutMapping("/tds-slabs")
	@RequirePermission("PAYROLL_MANAGE")
	public TdsSlabsResponse saveSlabs(@Valid @RequestBody TdsSlabsRequest request) {
		Regime regime = parseRegime(request.regime());
		LocalDate year = LocalDate.of(PayrollRequestParams.financialYear(request.financialYear()), 4, 1);
		List<TdsCalculator.Slab> saved = tdsService.saveSlabs(year, regime,
				request.slabs().stream().map(s -> new TdsCalculator.Slab(s.minIncome(), s.maxIncome(), s.rate())).toList());
		return TdsSlabsResponse.of(year, regime.name(), true, year, saved);
	}

	private static Regime parseRegime(String regime) {
		try {
			return Regime.valueOf(regime == null ? "" : regime.trim().toUpperCase());
		}
		catch (IllegalArgumentException e) {
			throw new InvalidRequestException("Regime must be NEW or OLD");
		}
	}
}
