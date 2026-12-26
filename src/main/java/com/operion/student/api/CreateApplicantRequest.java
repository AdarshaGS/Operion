package com.operion.student.api;

import java.time.LocalDate;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The guardian contact is optional at enquiry, but the applicant cannot be verified without a name and phone. */
public record CreateApplicantRequest(@NotNull Long personId, @NotNull LocalDate inquiryDate, @Size(max = 100) String source, @Size(max = 2000) String notes,
		Long targetAcademicYearId, @Size(max = 200) String guardianName, @Size(max = 30) String guardianPhone,
		@Email @Size(max = 200) String guardianEmail) {
}
