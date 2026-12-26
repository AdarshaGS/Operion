package com.operion.student.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

public record EndSuspensionRequest(@NotNull LocalDate endedOn) {
}
