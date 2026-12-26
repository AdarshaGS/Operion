package com.operion.student.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Informational admission fee taken at applicant stage; the recorder is the authenticated user, never the client. */
public record RecordAdmissionFeeRequest(@NotNull BigDecimal amount, @NotBlank @Size(max = 30) String mode,
		@Size(max = 100) String reference, @NotNull LocalDate paidOn) {
}
