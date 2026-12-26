package com.operion.payroll;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

import com.operion.payroll.StatutoryCalculator.Slab;

/**
 * Built-in starting Professional Tax slabs, copied into an organisation the first time it chooses a state.
 *
 * <p>UNVERIFIED DEFAULTS: every number below is from memory for convenience and has not been checked against the current
 * state notifications. Confirm with your CA and edit the slabs before enabling Professional Tax. Maharashtra uses the
 * slabs for men (women have a higher exemption) and Tamil Nadu is shown as monthly equivalents of the half-yearly tax.
 * Upper limits are inclusive; "null" is no upper limit.
 */
final class PtSlabDefaults {

	private static final Map<String, List<Slab>> BY_STATE = new TreeMap<>();

	static {
		BY_STATE.put("Karnataka", List.of(slab(0, 24999, 0, null, null), slab(25000, null, 200, 2, 300)));
		BY_STATE.put("Maharashtra", List.of(slab(0, 7500, 0, null, null), slab(7501, 10000, 175, null, null),
				slab(10001, null, 200, 2, 300)));
		BY_STATE.put("Tamil Nadu", List.of(slab(0, 3500, 0, null, null), slab(3501, 5000, 22.5, null, null),
				slab(5001, 7500, 52.5, null, null), slab(7501, 10000, 115, null, null), slab(10001, 12500, 171, null, null),
				slab(12501, null, 208, null, null)));
		BY_STATE.put("Telangana", List.of(slab(0, 15000, 0, null, null), slab(15001, 20000, 150, null, null),
				slab(20001, null, 200, null, null)));
		BY_STATE.put("West Bengal", List.of(slab(0, 10000, 0, null, null), slab(10001, 15000, 110, null, null),
				slab(15001, 25000, 130, null, null), slab(25001, 40000, 150, null, null), slab(40001, null, 200, null, null)));
	}

	private PtSlabDefaults() {
	}

	static List<String> states() {
		return List.copyOf(BY_STATE.keySet());
	}

	/** The canonical spelling of a built-in state (case-insensitive), if there is a default table for it. */
	static Optional<String> canonicalState(String state) {
		return BY_STATE.keySet().stream().filter(name -> name.equalsIgnoreCase(state.trim())).findFirst();
	}

	static List<Slab> forState(String canonicalState) {
		return BY_STATE.getOrDefault(canonicalState, List.of());
	}

	private static Slab slab(double min, Integer max, double amount, Integer overrideMonth, Integer overrideAmount) {
		return new Slab(BigDecimal.valueOf(min).setScale(2), max == null ? null : BigDecimal.valueOf(max).setScale(2),
				BigDecimal.valueOf(amount).setScale(2), overrideMonth,
				overrideAmount == null ? null : BigDecimal.valueOf(overrideAmount).setScale(2));
	}
}
