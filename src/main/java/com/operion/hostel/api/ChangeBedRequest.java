package com.operion.hostel.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

public record ChangeBedRequest(@NotNull Long bedId, @NotNull LocalDate date, Boolean genderConfirmed) {
}
