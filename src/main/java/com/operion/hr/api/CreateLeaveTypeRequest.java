package com.operion.hr.api;

import java.time.LocalDate;

import com.operion.hr.LeaveCreditMethod;
import com.operion.hr.LeaveCreditSettings;
import jakarta.validation.constraints.Size;

/** Lengths match leave_types.code (30) and leave_types.name (100). */
public record CreateLeaveTypeRequest(@Size(max = 30) String code, @Size(max = 100) String name, Double defaultAnnualDays,
		Boolean isUnpaid, LeaveCreditMethod creditMethod, Double monthlyDays, LocalDate creditFrom, Double maxBalance) {

	/** YEARLY when not given. */
	public LeaveCreditSettings credit() {
		return creditMethod == null ? LeaveCreditSettings.YEARLY : new LeaveCreditSettings(creditMethod, monthlyDays, creditFrom, maxBalance);
	}
}
