package com.operion.attendance.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

/** Bulk lock - campusId / academicYearId are optional narrowing filters (null = no filter). */
public record LockSubmittedRegistersRequest(@NotNull LocalDate date, Long campusId, Long academicYearId) {
}
