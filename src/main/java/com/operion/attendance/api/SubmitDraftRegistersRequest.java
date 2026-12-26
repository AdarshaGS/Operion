package com.operion.attendance.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;

/** Bulk submit - campusId / academicYearId are optional narrowing filters (null = no filter). */
public record SubmitDraftRegistersRequest(@NotNull LocalDate date, Long campusId, Long academicYearId) {
}
