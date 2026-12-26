package com.operion.student.api;

import com.operion.student.ApplicantStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record TransitionApplicantRequest(@NotNull ApplicantStatus toStatus, @Size(max = 1000) String reason,
		@Size(max = 2000) String notes) {
}
