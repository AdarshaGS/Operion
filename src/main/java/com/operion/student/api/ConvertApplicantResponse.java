package com.operion.student.api;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonUnwrapped;

/** The admitted student (fields flattened, as before) plus, when a section was given, the enrolment and the fee names applied. */
public record ConvertApplicantResponse(@JsonUnwrapped StudentResponse student, StudentEnrollmentResponse enrollment,
		List<String> feesApplied) {
}
