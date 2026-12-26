package com.operion.examination.api;

import java.time.Instant;

import com.operion.examination.YearResult;
import com.operion.examination.YearResultOutcome;
import com.operion.student.Student;

public record YearResultResponse(Long id, Long enrollmentId, Long studentId, String studentName, String admissionNumber,
		YearResultOutcome computedOutcome, YearResultOutcome overrideOutcome, String overrideReason, Instant overrideAt,
		YearResultOutcome effectiveOutcome, Instant computedAt) {

	public static YearResultResponse from(YearResult result, Student student) {
		String name = null;
		String admissionNumber = null;
		if (student != null) {
			String last = student.getPerson().getLastName();
			name = last == null || last.isBlank() ? student.getPerson().getFirstName() : student.getPerson().getFirstName() + " " + last;
			admissionNumber = student.getAdmissionNumber();
		}
		return new YearResultResponse(result.getId(), result.getEnrollmentId(), result.getStudentId(), name, admissionNumber,
				result.getComputedOutcome(), result.getOverrideOutcome(), result.getOverrideReason(), result.getOverrideAt(),
				result.getEffectiveOutcome(), result.getComputedAt());
	}
}
