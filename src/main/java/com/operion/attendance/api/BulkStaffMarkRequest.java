package com.operion.attendance.api;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

public record BulkStaffMarkRequest(
		@NotNull Long campusId, @NotNull LocalDate attendanceDate, @NotEmpty @Valid List<Mark> marks) {

	public record Mark(@NotNull Long personId, @NotBlank String status, Instant checkInTime, String remarks) {
	}
}
