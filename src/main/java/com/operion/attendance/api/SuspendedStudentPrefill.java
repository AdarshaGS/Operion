package com.operion.attendance.api;

/** One student on suspension / long leave for the register date, with the suggested mark. */
public record SuspendedStudentPrefill(
		Long studentEnrollmentId, Long studentId, String kind, String status, boolean excused, String remarks) {
}
