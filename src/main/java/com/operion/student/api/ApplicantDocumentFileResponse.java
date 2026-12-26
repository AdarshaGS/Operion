package com.operion.student.api;

import java.time.Instant;

import com.operion.storage.AssetStorageService;
import com.operion.student.ApplicantDocument;

/** File URL comes from the asset store's resolver - raw storage paths are never exposed. */
public record ApplicantDocumentFileResponse(Long id, Long applicantId, String docType, String fileReference,
		String fileUrl, String fileName, String mimeType, String verificationStatus, Long verifiedByUserId,
		Instant verifiedAt, String rejectionReason, String recordStatus, boolean superseded) {

	static ApplicantDocumentFileResponse from(ApplicantDocument document, AssetStorageService assetStorageService) {
		return new ApplicantDocumentFileResponse(document.getId(), document.getApplicant().getId(),
				document.getDocType(), document.getFileRef(), assetStorageService.resolveUrl(document.getFileRef()),
				document.getFileName(), document.getMimeType(), document.getVerificationStatus().name(),
				document.getVerifiedByUserId(), document.getVerifiedAt(), document.getRejectionReason(),
				document.getRecordStatus().name(), !document.isActive());
	}
}
