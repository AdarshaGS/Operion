package com.operion.billing;

import java.time.LocalDate;

/** Indian financial year (1 April - 31 March) label used in invoice numbers, e.g. 31 Mar 2026 -> "25-26", 1 Apr 2026 -> "26-27". */
public final class FinancialYear {

	private FinancialYear() {
	}

	public static String of(LocalDate date) {
		int startYear = date.getMonthValue() >= 4 ? date.getYear() : date.getYear() - 1;
		return String.format("%02d-%02d", startYear % 100, (startYear + 1) % 100);
	}
}
