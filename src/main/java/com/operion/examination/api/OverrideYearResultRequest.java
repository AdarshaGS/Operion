package com.operion.examination.api;

import com.operion.examination.YearResultOutcome;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record OverrideYearResultRequest(@NotNull YearResultOutcome outcome, @NotBlank String reason) {
}
