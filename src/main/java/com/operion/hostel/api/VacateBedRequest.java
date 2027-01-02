package com.operion.hostel.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record VacateBedRequest(@NotNull LocalDate toDate, @NotBlank @Size(max = 500) String reason) {
}
