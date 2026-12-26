package com.operion.academic.api;

import jakarta.validation.constraints.NotNull;

/** weeklyPeriods is optional; leaving it out means the subject has no weekly quota in this class. */
public record AssignSubjectRequest(@NotNull Long subjectId, Integer weeklyPeriods) {
}
