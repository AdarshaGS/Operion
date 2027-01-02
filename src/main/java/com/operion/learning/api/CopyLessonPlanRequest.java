package com.operion.learning.api;

import java.time.LocalDate;

public record CopyLessonPlanRequest(Long sectionId, LocalDate planDate) {
}
