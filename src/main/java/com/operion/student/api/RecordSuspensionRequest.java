package com.operion.student.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** No approvedBy: the approver is always the authenticated user. toDate is required for SUSPENSION (checked in the service). */
public record RecordSuspensionRequest(
		@NotBlank String kind, @NotNull LocalDate fromDate, LocalDate toDate, @NotBlank @Size(max = 500) String reason) {
}
