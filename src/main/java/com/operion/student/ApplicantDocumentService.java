package com.operion.student;

import java.time.Instant;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.storage.AssetStorageService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Uploaded applicant documents (file reference + verification). The file itself lives behind the asset storage
 * seam; this only holds the reference. Verified documents are carried over to the student on conversion.
 */
@Service
public class ApplicantDocumentService {

	private static final java.util.Set<String> ALLOWED_MIME_TYPES =
			java.util.Set.of("image/png", "image/jpeg", "application/pdf");

	private final ApplicantRepository applicantRepository;
	private final ApplicantDocumentRepository documentRepository;
	private final AssetStorageService assetStorageService;
	private final AuditLogService auditLogService;

	public ApplicantDocumentService(ApplicantRepository applicantRepository,
			ApplicantDocumentRepository documentRepository, AssetStorageService assetStorageService,
			AuditLogService auditLogService) {
		this.applicantRepository = applicantRepository;
		this.documentRepository = documentRepository;
		this.assetStorageService = assetStorageService;
		this.auditLogService = auditLogService;
	}

	/** Records an uploaded file; a previous ACTIVE file of the same type is superseded, never overwritten. */
	@Transactional
	public ApplicantDocument upload(Long applicantId, String docType, String fileRef, String fileName, String mimeType) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("Documents cannot be uploaded for an applicant who is " + applicant.getStatus());
		}
		if (docType == null || !ApplicantService.DOCUMENT_TYPES.contains(docType)) {
			throw new InvalidRequestException("Unknown document type " + docType);
		}
		if (fileRef == null || fileRef.isBlank() || fileName == null || fileName.isBlank()) {
			throw new InvalidRequestException("File reference and file name are required");
		}
		if (mimeType != null && !mimeType.isBlank() && !ALLOWED_MIME_TYPES.contains(mimeType)) {
			throw new InvalidRequestException("Only PNG, JPG, or PDF files are accepted");
		}
		// References are only handed out by the (tenant-agnostic, unguessable-UUID) asset store; reject anything it doesn't hold.
		if (!assetStorageService.exists(fileRef)) {
			throw new InvalidRequestException("Unknown file reference - upload the file first");
		}
		documentRepository.findByApplicantIdAndDocTypeAndFileRefIsNotNullAndRecordStatus(
				applicantId, docType, StudentDocumentStatus.ACTIVE).forEach(previous -> {
					previous.supersede();
					documentRepository.save(previous);
				});
		clearVerification(applicant, "document uploaded");
		ApplicantDocument saved = documentRepository.save(
				ApplicantDocument.upload(applicant, docType, fileRef, fileName.trim(), mimeType));
		auditLogService.record("Applicant", applicantId, "APPLICANT_DOCUMENT_UPLOADED", null, docType);
		return saved;
	}

	/** VERIFIED or REJECTED (reason required). Only an ACTIVE uploaded file can be verified. */
	@Transactional
	public ApplicantDocument verify(Long applicantId, Long documentId, DocumentVerificationStatus status, String reason) {
		if (status == null || status == DocumentVerificationStatus.PENDING) {
			throw new InvalidRequestException("Verification status must be VERIFIED or REJECTED");
		}
		String trimmed = reason == null || reason.isBlank() ? null : reason.trim();
		if (status == DocumentVerificationStatus.REJECTED && trimmed == null) {
			throw new InvalidRequestException("A reason is required to reject a document");
		}
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("Documents cannot be verified for an applicant who is " + applicant.getStatus());
		}
		ApplicantDocument document = documentRepository
				.findByIdAndApplicantIdAndFileRefIsNotNull(documentId, applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No document with id " + documentId));
		if (!document.isActive()) {
			throw new IllegalStateException("A superseded document cannot be verified");
		}
		DocumentVerificationStatus before = document.getVerificationStatus();
		clearVerification(applicant, "document verification changed");
		document.verify(status, trimmed, TenantContext.getActorId(), Instant.now());
		ApplicantDocument saved = documentRepository.save(document);
		auditLogService.record("Applicant", applicantId, "APPLICANT_DOCUMENT_VERIFIED", before, status);
		return saved;
	}

	/** A change to the documents invalidates a whole-record verification; the applicant must be re-verified. */
	private void clearVerification(Applicant applicant, String why) {
		if (applicant.isVerified()) {
			applicant.clearVerification();
			applicantRepository.save(applicant);
			auditLogService.record("Applicant", applicant.getId(), "APPLICANT_VERIFICATION_CLEARED", null, why);
		}
	}

	/** Uploaded files, newest first; superseded rows are included and flagged by their record status. */
	public List<ApplicantDocument> list(Long applicantId) {
		applicantRepository.findById(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		List<ApplicantDocument> all = documentRepository.findByApplicantIdAndFileRefIsNotNullOrderByIdDesc(applicantId);
		return java.util.stream.Stream.concat(all.stream().filter(ApplicantDocument::isActive),
				all.stream().filter(d -> !d.isActive())).toList();
	}
}
