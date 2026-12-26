package com.operion.examination.api;

import jakarta.validation.constraints.NotBlank;

public record UnfinaliseYearResultsRequest(@NotBlank String reason) {
}
