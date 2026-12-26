package com.operion.hr.api;

import java.time.LocalDate;

import com.operion.hr.LeaveCreditMethod;
import com.operion.hr.LeaveType;

public record LeaveTypeResponse(Long id, String code, String name, Double defaultAnnualDays, String status, boolean isUnpaid,
		LeaveCreditMethod creditMethod, Double monthlyDays, LocalDate creditFrom, Double maxBalance) {

	public static LeaveTypeResponse from(LeaveType leaveType) {
		return new LeaveTypeResponse(leaveType.getId(), leaveType.getCode(), leaveType.getName(),
				leaveType.getDefaultAnnualDays(), leaveType.getStatus().name(), leaveType.isUnpaid(),
				leaveType.getCreditMethod(), leaveType.getMonthlyDays(), leaveType.getCreditFrom(), leaveType.getMaxBalance());
	}
}
