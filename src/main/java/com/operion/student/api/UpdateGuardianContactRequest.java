package com.operion.student.api;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The guardian to contact about an application; name and phone are what verification checks. */
public record UpdateGuardianContactRequest(@NotBlank @Size(max = 200) String guardianName,
		@NotBlank @Size(max = 30) String guardianPhone, @Email @Size(max = 200) String guardianEmail) {
}
