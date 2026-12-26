package com.operion.payroll;

public enum PayslipLineSource {
	BASIC,
	STRUCTURE,
	ADJUSTMENT,
	/** Recovery of a staff loan or advance (see {@link StaffLoan}); the line carries the loan id. */
	LOAN,
	/** Salary revision arrears for past months (see {@link ArrearsCalculator}); a normal EARNING line, counted in the statutory bases. */
	ARREARS,
	/** Employee PF, ESI or Professional Tax (see {@link StatutoryCalculator}); always a DEDUCTION, recomputed from current settings. */
	STATUTORY,
	/** Monthly income tax deducted at source (see {@link TdsCalculator}); always a DEDUCTION, recomputed from current settings. */
	TDS
}
