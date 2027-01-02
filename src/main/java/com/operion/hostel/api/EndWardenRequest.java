package com.operion.hostel.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

public record EndWardenRequest(@NotNull LocalDate toDate) {
}
