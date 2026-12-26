package com.operion.hr.api;

/** {@code allocationsAdded} counts staff + leave type pairs; {@code staffUpdated} the staff who got at least one of them. */
public record ApplyDefaultLeaveDaysResponse(Long academicYearId, int staffUpdated, int allocationsAdded) {
}
