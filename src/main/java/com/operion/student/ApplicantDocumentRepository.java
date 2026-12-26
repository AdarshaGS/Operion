package com.operion.student;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ApplicantDocumentRepository extends JpaRepository<ApplicantDocument, Long> {

	List<ApplicantDocument> findByApplicantId(Long applicantId);

	/** Checklist-only rows (no uploaded file). */
	List<ApplicantDocument> findByApplicantIdAndFileRefIsNull(Long applicantId);

	/** Uploaded files, newest first. */
	List<ApplicantDocument> findByApplicantIdAndFileRefIsNotNullOrderByIdDesc(Long applicantId);

	java.util.Optional<ApplicantDocument> findByIdAndApplicantIdAndFileRefIsNotNull(Long id, Long applicantId);

	List<ApplicantDocument> findByApplicantIdAndDocTypeAndFileRefIsNotNullAndRecordStatus(
			Long applicantId, String docType, StudentDocumentStatus recordStatus);

	List<ApplicantDocument> findByApplicantIdAndFileRefIsNotNullAndRecordStatusAndVerificationStatus(
			Long applicantId, StudentDocumentStatus recordStatus, DocumentVerificationStatus verificationStatus);
}
