package com.operion.payroll;

import java.math.BigDecimal;
import java.util.List;

import com.operion.payroll.TdsCalculator.Regime;
import com.operion.payroll.TdsCalculator.Slab;

/**
 * Built-in starting income-tax numbers, copied into an organisation the first time it saves its TDS settings.
 *
 * <p>UNVERIFIED DEFAULT, CONFIRM WITH YOUR CA: every number below (slab limits and rates, standard deductions, the 87A rebate limits
 * and maxima, the 4% cess, the 20% no-PAN rate) is from memory for convenience and has not been checked against the current Finance
 * Act. The slabs are the new-regime and old-regime (below 60 years) tables as understood for FY 2025-26; the application copies
 * them to whichever financial year the first save falls in. Bands are continuous: the income above a slab's minimum up to its
 * maximum is taxed at its rate.
 */
final class TdsDefaults {

	private TdsDefaults() {
	}

	static TdsCalculator.Settings settings() {
		return new TdsCalculator.Settings(false, bd(75000), bd(50000), bd(1200000), bd(60000), bd(500000), bd(12500), bd(4), bd(20));
	}

	static List<Slab> slabs(Regime regime) {
		if (regime == Regime.NEW) {
			return List.of(slab(0, 400000, 0), slab(400000, 800000, 5), slab(800000, 1200000, 10), slab(1200000, 1600000, 15),
					slab(1600000, 2000000, 20), slab(2000000, 2400000, 25), slab(2400000, null, 30));
		}
		return List.of(slab(0, 250000, 0), slab(250000, 500000, 5), slab(500000, 1000000, 20), slab(1000000, null, 30));
	}

	private static Slab slab(long min, Integer max, int rate) {
		return new Slab(bd(min), max == null ? null : bd(max.longValue()), bd(rate));
	}

	private static BigDecimal bd(long value) {
		return BigDecimal.valueOf(value).setScale(2);
	}
}
