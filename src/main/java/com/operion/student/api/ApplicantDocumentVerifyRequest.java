package com.operion.student.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ApplicantDocumentVerifyRequest(@NotBlank @Size(max = 20) String verificationStatus, @Size(max = 1000) String reason) {
}
