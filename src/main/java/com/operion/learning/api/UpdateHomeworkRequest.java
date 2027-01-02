package com.operion.learning.api;

import java.time.LocalDate;

public record UpdateHomeworkRequest(String title, String description, LocalDate dueDate, String attachmentRef) {
}
