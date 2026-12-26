package com.operion.hr;

/** Summed leave days for one staff member, leave type and request status - the projection behind the batch balance queries. */
public record LeaveDaysTotal(Long staffProfileId, Long leaveTypeId, LeaveRequestStatus status, Double days) {
}
