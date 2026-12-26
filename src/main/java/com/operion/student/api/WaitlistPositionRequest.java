package com.operion.student.api;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record WaitlistPositionRequest(@NotNull @Min(1) Integer position) {
}
