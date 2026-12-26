package com.operion.student.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/** {@code sectionId} (with optional {@code academicYearId}, default the current year, and {@code rollNumber})
 * makes approval admit and enrol in one transaction; without it the student is only admitted.
 * {@code admissionNumber} is optional, same as CreateStudentRequest's - convert()
 * delegates to StudentService.admit(), which auto-generates one when null/blank (#142). */
public record ConvertApplicantRequest(String admissionNumber, @NotNull LocalDate admissionDate,
		String admissionSource, String previousSchool, String tcNumber, @PositiveOrZero Double entranceScore, String bloodGroup,
		String category, String nationality, String remarks, String medicalAlerts, String emergencyContactName,
		String emergencyContactPhone, Long academicYearId, Long sectionId, Integer rollNumber) {
}
