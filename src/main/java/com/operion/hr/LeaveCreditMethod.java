package com.operion.hr;

/** How a leave type's days reach staff balances. */
public enum LeaveCreditMethod {
	/** Allocated for the whole year at once, by HR or from the default annual days. */
	YEARLY,
	/** Added month by month by {@link LeaveCreditScheduler}. */
	MONTHLY
}
