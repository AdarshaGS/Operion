package com.operion.billing.expense;

/** How a cost category scales: one shared pool, per school won, or per enrolled student. */
public enum CostType {
	SHARED_FIXED,
	PER_SCHOOL,
	PER_STUDENT
}
