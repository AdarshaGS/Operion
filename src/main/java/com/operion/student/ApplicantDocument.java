package com.operion.student;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One row of an applicant's staff-managed received-documents checklist. */
@Getter
@Entity
@Table(name = "applicant_documents")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ApplicantDocument extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "applicant_id")
	private Applicant applicant;

	@Column(name = "doc_type", nullable = false, length = 50)
	private String docType;

	@Column(nullable = false)
	private boolean received;

	/** Uploaded file reference; null for a plain received-checklist row. */
	@Column(name = "file_ref")
	private String fileRef;

	@Column(name = "file_name")
	private String fileName;

	@Column(name = "mime_type")
	private String mimeType;

	/** Null for checklist-only rows. */
	@jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
	@Column(name = "verification_status", length = 20)
	private DocumentVerificationStatus verificationStatus;

	@Column(name = "verified_by_user_id")
	private Long verifiedByUserId;

	@Column(name = "verified_at")
	private java.time.Instant verifiedAt;

	@Column(name = "rejection_reason", length = 1000)
	private String rejectionReason;

	@jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
	@Column(name = "record_status", nullable = false, length = 20)
	private StudentDocumentStatus recordStatus = StudentDocumentStatus.ACTIVE;

	/** A file upload: pending verification, received by definition. */
	public static ApplicantDocument upload(Applicant applicant, String docType, String fileRef, String fileName,
			String mimeType) {
		ApplicantDocument document = new ApplicantDocument(applicant, docType, true);
		document.fileRef = fileRef;
		document.fileName = fileName;
		document.mimeType = mimeType;
		document.verificationStatus = DocumentVerificationStatus.PENDING;
		return document;
	}

	public boolean hasFile() {
		return fileRef != null;
	}

	public boolean isActive() {
		return recordStatus == StudentDocumentStatus.ACTIVE;
	}

	public void supersede() {
		this.recordStatus = StudentDocumentStatus.SUPERSEDED;
	}

	public void verify(DocumentVerificationStatus status, String reason, Long userId, java.time.Instant at) {
		this.verificationStatus = status;
		this.rejectionReason = status == DocumentVerificationStatus.REJECTED ? reason : null;
		this.verifiedByUserId = userId;
		this.verifiedAt = at;
	}

	public ApplicantDocument(Applicant applicant, String docType, boolean received) {
		this.applicant = applicant;
		this.docType = docType;
		this.received = received;
	}

	public void markReceived(boolean received) {
		this.received = received;
	}
}
