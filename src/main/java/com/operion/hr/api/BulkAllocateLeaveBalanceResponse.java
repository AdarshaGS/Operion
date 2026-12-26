package com.operion.hr.api;

import java.util.List;

public record BulkAllocateLeaveBalanceResponse(Long leaveTypeId, Long academicYearId, double allocatedDays, int allocatedCount,
		List<Long> staffProfileIds) {
}
