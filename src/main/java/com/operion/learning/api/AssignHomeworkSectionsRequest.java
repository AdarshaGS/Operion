package com.operion.learning.api;

import java.time.LocalDate;
import java.util.List;

public record AssignHomeworkSectionsRequest(List<Long> sectionIds, Long subjectId, String title, String description,
		LocalDate dueDate, String attachmentRef) {
}
