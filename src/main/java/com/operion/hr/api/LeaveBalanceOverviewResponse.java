package com.operion.hr.api;

import java.util.List;

/** Every leave type plus, per staff member, one balance entry for each of them (zero-allocated included) for one academic year. */
public record LeaveBalanceOverviewResponse(Long academicYearId, List<LeaveTypeResponse> leaveTypes, List<StaffLeaveBalancesResponse> staff) {

	/** {@code usedDays} counts APPROVED requests, {@code pendingDays} counts requests still awaiting a decision;
	 * {@code remainingDays} is allocated minus used (pending days are not deducted until approval).
	 * {@code allocationSet} tells "nobody has set this yet" (false) from an allocation of 0 days (true). */
	public record Balance(Long leaveTypeId, double allocatedDays, double usedDays, double pendingDays, double remainingDays,
			boolean allocationSet) {
	}

	public record StaffLeaveBalancesResponse(Long staffProfileId, String personName, String employeeCode, Long departmentId,
			String departmentName, String status, List<Balance> balances) {
	}
}
