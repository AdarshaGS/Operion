package com.operion.hr.api;

import java.time.LocalDate;

import com.operion.hr.LeaveCreditMethod;
import com.operion.hr.LeaveCreditSettings;
import jakarta.validation.constraints.Size;

/** The name length matches leave_types.name (100). */
public record UpdateLeaveTypeRequest(@Size(max = 100) String name, Double defaultAnnualDays,
		Boolean isUnpaid, LeaveCreditMethod creditMethod, Double monthlyDays, LocalDate creditFrom, Double maxBalance) {

	/** Null when not given: the current settings stay. */
	public LeaveCreditSettings credit() {
		return creditMethod == null ? null : new LeaveCreditSettings(creditMethod, monthlyDays, creditFrom, maxBalance);
	}
}
