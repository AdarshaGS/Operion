package com.operion.student;

import java.util.ArrayList;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Whole-record verification before conversion. The checklist rules:
 * <ul>
 * <li>name, date of birth and guardian name + phone are present;</li>
 * <li>each type in {@link #REQUIRED_DOCUMENT_TYPES} has an ACTIVE uploaded file whose status is VERIFIED - a
 * plain "received" tick is deliberately not enough (the stricter rule). PREVIOUS_MARKSHEET and TRANSFER_CERTIFICATE
 * only apply to transferring students so they are not required;</li>
 * <li>an assessment with outcome PASS exists, when the org requires assessments.</li>
 * </ul>
 * Verification is cleared again by document uploads / verification changes, checklist edits, assessment re-records
 * and inquiry-detail changes.
 */
@Service
public class ApplicantVerificationService {

	public static final List<String> REQUIRED_DOCUMENT_TYPES = List.of("BIRTH_CERTIFICATE", "ADDRESS_PROOF", "PHOTO");

	/** Thrown (as a 409) when conversion finds a previously verified record no longer passes the checklist. */
	public static class StaleVerificationException extends IllegalStateException {
		public StaleVerificationException(String message) {
			super(message);
		}
	}

	public record Item(String code, String label, boolean passed, String detail) {
	}

	public record Checklist(List<Item> items, boolean verified, boolean allPassed) {
	}

	private final ApplicantRepository applicantRepository;
	private final ApplicantDocumentRepository documentRepository;
	private final ApplicantAssessmentRepository assessmentRepository;
	private final AdmissionSettingsRepository settingsRepository;
	private final AuditLogService auditLogService;

	public ApplicantVerificationService(ApplicantRepository applicantRepository,
			ApplicantDocumentRepository documentRepository, ApplicantAssessmentRepository assessmentRepository,
			AdmissionSettingsRepository settingsRepository, AuditLogService auditLogService) {
		this.applicantRepository = applicantRepository;
		this.documentRepository = documentRepository;
		this.assessmentRepository = assessmentRepository;
		this.settingsRepository = settingsRepository;
		this.auditLogService = auditLogService;
	}

	public Checklist checklist(Long applicantId) {
		Applicant applicant = applicantRepository.findById(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		return build(applicant);
	}

	/** Verifies the record (ADMISSION_VERIFY is enforced by the controller). Fails if any checklist item fails. */
	@Transactional
	public Applicant verify(Long applicantId, String notes) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("An applicant who is " + applicant.getStatus() + " cannot be verified");
		}
		if (notes != null && notes.trim().length() > 1000) {
			throw new InvalidRequestException("Notes must be at most 1000 characters");
		}
		Checklist checklist = build(applicant);
		if (!checklist.allPassed()) {
			String failing = String.join(", ", checklist.items().stream().filter(i -> !i.passed()).map(Item::label).toList());
			throw new IllegalStateException("Verification checklist incomplete: " + failing);
		}
		applicant.markVerified(TenantContext.getActorId(), notes == null || notes.isBlank() ? null : notes.trim());
		Applicant saved = applicantRepository.save(applicant);
		auditLogService.record("Applicant", applicantId, "APPLICANT_VERIFIED", null, saved.getVerifiedAt());
		return saved;
	}

	/**
	 * Re-runs the checklist on an applicant that is already flagged verified (caller holds the row lock). When it no
	 * longer passes - e.g. the Person's name or date of birth was edited after verification - the verification is
	 * cleared and saved, then a {@link StaleVerificationException} is thrown; callers must not roll that clear back
	 * (noRollbackFor). Deliberately not @Transactional itself: it must join the caller's
	 * transaction without marking it rollback-only.
	 */
	public void requireStillVerified(Applicant applicant) {
		Checklist checklist = build(applicant);
		if (checklist.allPassed()) {
			return;
		}
		String failing = String.join(", ", checklist.items().stream().filter(i -> !i.passed()).map(Item::label).toList());
		applicant.clearVerification();
		applicantRepository.save(applicant);
		auditLogService.record("Applicant", applicant.getId(), "APPLICANT_VERIFICATION_CLEARED", null,
				"checklist failed at conversion: " + failing);
		throw new StaleVerificationException("The verification is no longer valid (" + failing + "); verify the applicant again");
	}

	private Checklist build(Applicant applicant) {
		List<Item> items = new ArrayList<>();
		var person = applicant.getPerson();
		items.add(new Item("NAME", "Applicant name", notBlank(person.getFirstName()), null));
		items.add(new Item("DATE_OF_BIRTH", "Date of birth", person.getDateOfBirth() != null, null));
		items.add(new Item("GUARDIAN_CONTACT", "Guardian name and phone",
				notBlank(applicant.getGuardianName()) && notBlank(applicant.getGuardianPhone()), null));
		List<ApplicantDocument> files = documentRepository
				.findByApplicantIdAndFileRefIsNotNullOrderByIdDesc(applicant.getId()).stream()
				.filter(ApplicantDocument::isActive).toList();
		for (String type : REQUIRED_DOCUMENT_TYPES) {
			boolean ok = files.stream().anyMatch(d -> type.equals(d.getDocType())
					&& d.getVerificationStatus() == DocumentVerificationStatus.VERIFIED);
			items.add(new Item("DOCUMENT_" + type, type.replace('_', ' ').toLowerCase() + " verified", ok,
					ok ? null : "needs an uploaded file marked VERIFIED"));
		}
		boolean assessmentRequired = settingsRepository.findByOrganisationId(TenantContext.getOrganisationId())
				.map(AdmissionSettings::isAssessmentRequired).orElse(false);
		if (assessmentRequired) {
			boolean passed = assessmentRepository.findByApplicantId(applicant.getId())
					.map(a -> a.getOutcome() == ApplicantAssessment.Outcome.PASS).orElse(false);
			items.add(new Item("ASSESSMENT", "Entrance assessment passed", passed, null));
		}
		return new Checklist(items, applicant.isVerified(), items.stream().allMatch(Item::passed));
	}

	private static boolean notBlank(String value) {
		return value != null && !value.isBlank();
	}
}
