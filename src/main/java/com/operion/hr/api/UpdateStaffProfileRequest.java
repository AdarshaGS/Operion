package com.operion.hr.api;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Full replacement of a staff member's job details: null reportingManagerId/campusId/departmentId clears it.
 * {@code effectiveDate} is only needed (and only used) when campus, department or designation change. */
public record UpdateStaffProfileRequest(@NotBlank @Size(max = 30) String employeeCode, String employmentType, LocalDate dateOfJoining,
		Long reportingManagerId, Long campusId, Long departmentId, Long designationId, LocalDate effectiveDate) {
}
