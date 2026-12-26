package com.operion.hr.api;

import java.util.List;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record BulkAllocateLeaveBalanceRequest(@NotEmpty @Size(max = 500) List<@NotNull Long> staffProfileIds, @NotNull Long leaveTypeId,
		@NotNull Long academicYearId, @NotNull Double allocatedDays) {
}
