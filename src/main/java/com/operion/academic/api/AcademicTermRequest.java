package com.operion.academic.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record AcademicTermRequest(@NotBlank @Size(max = 100) String name, @NotNull Integer sequenceNo, @NotNull LocalDate startDate,
		@NotNull LocalDate endDate) {
}
