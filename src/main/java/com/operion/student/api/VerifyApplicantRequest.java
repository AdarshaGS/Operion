package com.operion.student.api;

import jakarta.validation.constraints.Size;

public record VerifyApplicantRequest(@Size(max = 1000) String notes) {
}
