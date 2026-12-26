package com.operion.hr.api;

import java.time.LocalDate;
import java.util.List;

/**
 * Where one staff member's days of a monthly leave type came from in an academic year.
 *
 * @param otherDays allocated days that are not monthly credits: what HR set or changed by hand (negative when HR took days away)
 */
public record LeaveCreditHistoryResponse(double allocatedDays, double otherDays, List<Credit> credits) {

	/** @param month first day of the credited month */
	public record Credit(LocalDate month, double days) {
	}
}
