package com.operion.student.api;

import jakarta.validation.constraints.NotBlank;

/** assessmentRequired is optional: null leaves the stored value unchanged. */
public record UpdateAdmissionSettingsRequest(@NotBlank String feeClearanceMode, Boolean assessmentRequired) {

	public UpdateAdmissionSettingsRequest(String feeClearanceMode) {
		this(feeClearanceMode, null);
	}
}
