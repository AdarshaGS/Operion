package com.operion.student;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.audit.AuditLogService;
import com.operion.identity.Person;
import com.operion.academic.Section;
import com.operion.organisation.AcademicYear;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Owns the applicant inquiry/review/reject/convert-to-student lifecycle and the received-documents checklist. */
@Service
public class ApplicantService {

	/** Default checklist - a constant, deliberately not per-org config. */
	public static final List<String> DOCUMENT_TYPES =
			List.of("BIRTH_CERTIFICATE", "PREVIOUS_MARKSHEET", "TRANSFER_CERTIFICATE", "ADDRESS_PROOF", "PHOTO");

	private static final List<ApplicantStatus> OPEN_STATUSES = List.copyOf(ApplicantStatus.OPEN);

	private final ApplicantRepository applicantRepository;
	private final StudentService studentService;
	private final ApplicantDocumentRepository applicantDocumentRepository;
	private final AuditLogService auditLogService;
	private final AdmissionEnrollmentPort admissionEnrollmentPort;
	private final ApplicantStageHistoryRepository historyRepository;
	private final ApplicantWaitlistService waitlistService;
	private final AdmissionSettingsRepository settingsRepository;
	private final ApplicantAssessmentRepository assessmentRepository;
	private final com.operion.organisation.AcademicYearRepository academicYearRepository;
	private final ApplicantVerificationService verificationService;

	public ApplicantService(ApplicantRepository applicantRepository, StudentService studentService,
			ApplicantDocumentRepository applicantDocumentRepository, AuditLogService auditLogService,
			AdmissionEnrollmentPort admissionEnrollmentPort, ApplicantStageHistoryRepository historyRepository,
			ApplicantWaitlistService waitlistService, AdmissionSettingsRepository settingsRepository,
			ApplicantAssessmentRepository assessmentRepository,
			com.operion.organisation.AcademicYearRepository academicYearRepository,
			ApplicantVerificationService verificationService) {
		this.historyRepository = historyRepository;
		this.admissionEnrollmentPort = admissionEnrollmentPort;
		this.applicantRepository = applicantRepository;
		this.studentService = studentService;
		this.applicantDocumentRepository = applicantDocumentRepository;
		this.auditLogService = auditLogService;
		this.waitlistService = waitlistService;
		this.settingsRepository = settingsRepository;
		this.assessmentRepository = assessmentRepository;
		this.academicYearRepository = academicYearRepository;
		this.verificationService = verificationService;
	}

	public Applicant inquire(Person person, LocalDate inquiryDate, String source, String notes) {
		return inquire(person, inquiryDate, source, notes, null);
	}

	/** {@code targetAcademicYearId} is optional; when given it must be a year of the caller's organisation (the
	 * tenant filter hides other organisations' years, so a foreign id reads as "not found"). */
	public Applicant inquire(Person person, LocalDate inquiryDate, String source, String notes, Long targetAcademicYearId) {
		return inquire(person, inquiryDate, source, notes, targetAcademicYearId, null, null, null);
	}

	/** The guardian contact is optional here; verification later requires a name and phone. */
	public Applicant inquire(Person person, LocalDate inquiryDate, String source, String notes, Long targetAcademicYearId,
			String guardianName, String guardianPhone, String guardianEmail) {
		requireNotFuture(inquiryDate, "Inquiry date");
		if (targetAcademicYearId != null
				&& academicYearRepository.findById(targetAcademicYearId).isEmpty()) {
			throw new InvalidRequestException("No academic year with id " + targetAcademicYearId);
		}
		if (applicantRepository.existsByPersonIdAndStatusIn(person.getId(), OPEN_STATUSES)) {
			throw new IllegalStateException("This person already has an open application");
		}
		Applicant applicant = new Applicant(person, inquiryDate, source, notes);
		if (targetAcademicYearId != null) {
			applicant.assignTargetAcademicYear(targetAcademicYearId);
		}
		applicant.recordGuardianContact(blankToNull(guardianName), blankToNull(guardianPhone), blankToNull(guardianEmail));
		return applicantRepository.save(applicant);
	}

	/** Adds or corrects the guardian contact of an open application; a verified record has to be verified again. */
	@Transactional
	public Applicant updateGuardianContact(Long applicantId, String guardianName, String guardianPhone, String guardianEmail) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("The guardian contact cannot be changed for an applicant who is " + applicant.getStatus());
		}
		String name = blankToNull(guardianName);
		String phone = blankToNull(guardianPhone);
		if (name == null || phone == null) {
			throw new InvalidRequestException("Guardian name and phone are required");
		}
		applicant.recordGuardianContact(name, phone, blankToNull(guardianEmail));
		Applicant saved = applicantRepository.save(applicant);
		// The contact details themselves stay out of the audit trail.
		auditLogService.record("Applicant", applicantId, "APPLICANT_GUARDIAN_CONTACT_UPDATED", null, null);
		return saved;
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	/** Allows one day of slack so a school ahead of the server's timezone can still record "today". */
	private static void requireNotFuture(LocalDate date, String what) {
		if (date.isAfter(LocalDate.now().plusDays(1))) {
			throw new InvalidRequestException(what + " must not be in the future");
		}
	}

	/** Alias: ENQUIRY -> APPLICATION. */
	@Transactional
	public Applicant startReview(Applicant applicant) {
		return transition(applicant, ApplicantStatus.APPLICATION, null, null);
	}

	/** Alias: -> REJECTED. */
	@Transactional
	public Applicant reject(Applicant applicant, String reason) {
		return transition(applicant, ApplicantStatus.REJECTED, reason, null);
	}

	/**
	 * Moves the applicant to {@code to} under a row lock, writing a history row and an audit record. Must run in a
	 * transaction (the lock needs one).
	 */
	@Transactional
	public Applicant transition(Applicant applicant, ApplicantStatus to, String reason, String notes) {
		Applicant locked = applicantRepository.findByIdForUpdate(applicant.getId())
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicant.getId()));
		ApplicantStatus before = locked.getStatus();
		if (to == ApplicantStatus.OFFERED && before.allowedNext().contains(to)) {
			requireAssessmentPassIfConfigured(locked);
		}
		locked.transitionTo(to, reason);
		if (before == ApplicantStatus.WAITLISTED) {
			waitlistService.onLeave(locked);
		}
		if (to == ApplicantStatus.WAITLISTED) {
			waitlistService.onEnter(locked);
		}
		Applicant saved = applicantRepository.save(locked);
		recordHistory(saved, before, to, reason, notes);
		return saved;
	}

	/**
	 * Records the optional admission fee taken at applicant stage. Purely informational: nothing in conversion or
	 * the fee-clearance gate reads it. The recorder is always the authenticated actor.
	 */
	@Transactional
	public Applicant recordAdmissionFee(Long applicantId, java.math.BigDecimal amount, String mode, String reference,
			LocalDate paidOn) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("An admission fee cannot be recorded for an applicant who is " + applicant.getStatus());
		}
		if (amount == null || amount.signum() <= 0 || amount.scale() > 2
				|| amount.compareTo(new java.math.BigDecimal("9999999999.99")) > 0) {
			throw new InvalidRequestException("Admission fee amount must be positive with at most 2 decimals");
		}
		if (mode == null || mode.isBlank() || mode.trim().length() > 30) {
			throw new InvalidRequestException("Payment mode is required (max 30 characters)");
		}
		if (reference != null && reference.trim().length() > 100) {
			throw new InvalidRequestException("Reference must be at most 100 characters");
		}
		if (paidOn == null) {
			throw new InvalidRequestException("Paid-on date is required");
		}
		requireNotFuture(paidOn, "Paid-on date");
		Object previous = applicant.getAdmissionFeeAmount();
		String trimmedReference = reference == null || reference.isBlank() ? null : reference.trim();
		applicant.recordAdmissionFee(amount, mode.trim(), trimmedReference, paidOn, TenantContext.getActorId());
		Applicant saved = applicantRepository.save(applicant);
		auditLogService.record("Applicant", applicantId, "APPLICANT_ADMISSION_FEE_RECORDED", previous, amount);
		return saved;
	}

	public List<ApplicantStageHistory> history(Long applicantId) {
		return historyRepository.findByApplicantIdOrderByChangedAtAscIdAsc(applicantId);
	}

	private void recordHistory(Applicant applicant, ApplicantStatus from, ApplicantStatus to, String reason, String notes) {
		historyRepository.save(new ApplicantStageHistory(applicant, from, to, reason == null ? null : reason.trim(),
				notes, TenantContext.getActorId()));
		auditLogService.record("Applicant", applicant.getId(), "APPLICANT_STAGE_CHANGED", from, to);
	}

	/** When the org requires an assessment, an offer needs a recorded PASS outcome. Default (no row / false) = no gate. */
	private void requireAssessmentPassIfConfigured(Applicant applicant) {
		boolean required = settingsRepository.findByOrganisationId(TenantContext.getOrganisationId())
				.map(AdmissionSettings::isAssessmentRequired).orElse(false);
		if (!required) {
			return;
		}
		boolean passed = assessmentRepository.findByApplicantId(applicant.getId())
				.map(a -> a.getOutcome() == ApplicantAssessment.Outcome.PASS).orElse(false);
		if (!passed) {
			throw new IllegalStateException("An entrance assessment with a PASS outcome is required before an offer can be made");
		}
	}

	/** Conversion needs a whole-record verification (see ApplicantVerificationService) that is still in force. */
	protected void requireVerifiedForConversion(Applicant applicant) {
		if (!applicant.isVerified()) {
			throw new IllegalStateException("The applicant's record must be verified before conversion");
		}
	}

	/** Admits the applicant's own Person as a Student, then marks the applicant CONVERTED - one atomic action. */
	@Transactional(noRollbackFor = ApplicantVerificationService.StaleVerificationException.class)
	public Student convert(Applicant requested, String admissionNumber, LocalDate admissionDate, String admissionSource,
			String previousSchool, String tcNumber, Double entranceScore, String bloodGroup, String category,
			String nationality, String remarks, String medicalAlerts, String emergencyContactName,
			String emergencyContactPhone) {
		// Re-read under a row lock so two concurrent conversions cannot both pass the status check.
		Applicant applicant = applicantRepository.findByIdForUpdate(requested.getId())
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + requested.getId()));
		if (applicant.getStatus() == ApplicantStatus.CONVERTED) {
			throw new IllegalStateException("Applicant has already been converted to a student");
		}
		if (applicant.getStatus() != ApplicantStatus.OFFERED) {
			throw new IllegalStateException("Only an applicant with an offer can be converted");
		}
		requireVerifiedForConversion(applicant);
		verificationService.requireStillVerified(applicant);
		requireNotFuture(admissionDate, "Admission date");
		ApplicantStatus before = applicant.getStatus();
		Student student = studentService.admit(applicant.getPerson(), admissionNumber, admissionDate, admissionSource,
				previousSchool, tcNumber, entranceScore, bloodGroup, category, nationality, remarks, medicalAlerts,
				emergencyContactName, emergencyContactPhone);
		applicant.markConverted();
		applicantRepository.save(applicant);
		carryOverVerifiedDocuments(applicant, student);
		recordHistory(applicant, before, ApplicantStatus.CONVERTED, "converted to student", null);
		auditLogService.record("Applicant", applicant.getId(), "APPLICANT_CONVERTED", before, applicant.getStatus());
		return student;
	}

	/** Copies ACTIVE, VERIFIED applicant files to the new student's documents (same file ref), as VERIFIED. */
	private void carryOverVerifiedDocuments(Applicant applicant, Student student) {
		List<ApplicantDocument> verified = applicantDocumentRepository
				.findByApplicantIdAndFileRefIsNotNullAndRecordStatusAndVerificationStatus(applicant.getId(),
						StudentDocumentStatus.ACTIVE, DocumentVerificationStatus.VERIFIED);
		for (ApplicantDocument document : verified) {
			StudentDocument copy = studentService.addDocument(student, document.getDocType(), document.getFileRef(),
					document.getFileName(), document.getMimeType());
			studentService.verifyDocument(copy, DocumentVerificationStatus.VERIFIED, document.getVerifiedByUserId());
		}
		if (!verified.isEmpty()) {
			auditLogService.record("Applicant", applicant.getId(), "APPLICANT_DOCUMENTS_CARRIED_OVER", null,
					verified.size());
		}
	}

	/** Result of approve-and-enrol: the student, their enrolment and the fee categories assigned to it. */
	public record Admitted(Student student, StudentEnrollment enrollment, List<String> feesApplied) {
	}

	/**
	 * Admits the applicant and enrols them into the section in the same transaction, so admission, placement
	 * and the class fees (via the enrolment port) all succeed or all roll back.
	 */
	@Transactional(noRollbackFor = ApplicantVerificationService.StaleVerificationException.class)
	public Admitted convertAndEnroll(Applicant applicant, String admissionNumber, LocalDate admissionDate,
			String admissionSource, String previousSchool, String tcNumber, Double entranceScore, String bloodGroup,
			String category, String nationality, String remarks, String medicalAlerts, String emergencyContactName,
			String emergencyContactPhone, AcademicYear academicYear, Section section, Integer rollNumber) {
		Student student = convert(applicant, admissionNumber, admissionDate, admissionSource, previousSchool, tcNumber,
				entranceScore, bloodGroup, category, nationality, remarks, medicalAlerts, emergencyContactName,
				emergencyContactPhone);
		StudentEnrollment enrollment = admissionEnrollmentPort.enroll(student, academicYear, section, rollNumber, admissionDate);
		return new Admitted(student, enrollment, admissionEnrollmentPort.appliedFeeNames(enrollment));
	}

	/** {ALL, <each status>} -> count. */
	public Map<String, Long> statusCounts() {
		Map<ApplicantStatus, Long> grouped = new java.util.EnumMap<>(ApplicantStatus.class);
		for (Object[] row : applicantRepository.countGroupedByStatus()) {
			grouped.put((ApplicantStatus) row[0], ((Number) row[1]).longValue());
		}
		Map<String, Long> counts = new LinkedHashMap<>();
		counts.put("ALL", grouped.values().stream().mapToLong(Long::longValue).sum());
		for (ApplicantStatus status : ApplicantStatus.values()) {
			counts.put(status.name(), grouped.getOrDefault(status, 0L));
		}
		return counts;
	}

	/** Every default checklist type, in fixed order, with received=false for rows never touched. */
	public Map<String, Boolean> documents(Long applicantId) {
		Map<String, Boolean> result = new LinkedHashMap<>();
		DOCUMENT_TYPES.forEach(type -> result.put(type, false));
		applicantDocumentRepository.findByApplicantId(applicantId).stream()
				.filter(document -> !document.hasFile() || document.isActive())
				.forEach(document -> result.merge(document.getDocType(), document.isReceived(), Boolean::logicalOr));
		return result;
	}

	/** Upsert by (applicant, docType); unknown doc types are rejected. */
	@Transactional
	public Map<String, Boolean> updateDocuments(Applicant requested, Map<String, Boolean> changes) {
		Applicant applicant = applicantRepository.findByIdForUpdate(requested.getId())
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + requested.getId()));
		if (!ApplicantStatus.OPEN.contains(applicant.getStatus())) {
			throw new IllegalStateException("The documents checklist cannot be changed for an applicant who is " + applicant.getStatus());
		}
		for (String docType : changes.keySet()) {
			if (!DOCUMENT_TYPES.contains(docType)) {
				throw new InvalidRequestException("Unknown document type " + docType);
			}
		}
		Map<String, ApplicantDocument> existing = new LinkedHashMap<>();
		applicantDocumentRepository.findByApplicantIdAndFileRefIsNull(applicant.getId())
				.forEach(document -> existing.put(document.getDocType(), document));
		if (applicant.isVerified()) {
			applicant.clearVerification();
			applicantRepository.save(applicant);
			auditLogService.record("Applicant", applicant.getId(), "APPLICANT_VERIFICATION_CLEARED", null,
					"documents checklist changed");
		}
		changes.forEach((docType, received) -> {
			ApplicantDocument document = existing.get(docType);
			if (document == null) {
				applicantDocumentRepository.save(new ApplicantDocument(applicant, docType, received));
			} else {
				document.markReceived(received);
				applicantDocumentRepository.save(document);
			}
		});
		return documents(applicant.getId());
	}
}
