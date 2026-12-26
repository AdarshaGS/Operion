package com.operion.student.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ApplicantDocumentUploadRequest(@NotBlank @Size(max = 50) String docType,
		@NotBlank @Size(max = 255) String fileReference, @NotBlank @Size(max = 255) String fileName,
		@Size(max = 100) String mimeType) {
}
