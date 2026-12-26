package com.operion.student.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.common.EnumParam;
import com.operion.storage.AssetStorageService;
import com.operion.student.Applicant;
import com.operion.student.ApplicantAssessment;
import com.operion.student.ApplicantAssessmentService;
import com.operion.student.ApplicantDocumentService;
import com.operion.student.ApplicantService;
import com.operion.student.ApplicantVerificationService;
import com.operion.student.DocumentVerificationStatus;
import com.operion.student.ApplicantFollowUpService;
import com.operion.student.ApplicantRepository;
import com.operion.student.ApplicantWaitlistService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Follow-ups and waitlist of the admissions pipeline. Literal paths win over ApplicantController's /{id} routes. */
@RestController
@RequestMapping("/api/v1/applicants")
@RequirePermission("STUDENT_VIEW")
public class ApplicantPipelineController {

	private final ApplicantFollowUpService followUpService;
	private final ApplicantWaitlistService waitlistService;
	private final ApplicantRepository applicantRepository;
	private final ApplicantDocumentService documentService;
	private final AssetStorageService assetStorageService;
	private final ApplicantAssessmentService assessmentService;
	private final ApplicantVerificationService verificationService;
	private final ApplicantService applicantService;

	public ApplicantPipelineController(ApplicantFollowUpService followUpService,
			ApplicantWaitlistService waitlistService, ApplicantRepository applicantRepository,
			ApplicantDocumentService documentService, AssetStorageService assetStorageService,
			ApplicantAssessmentService assessmentService, ApplicantVerificationService verificationService,
			ApplicantService applicantService) {
		this.assessmentService = assessmentService;
		this.verificationService = verificationService;
		this.applicantService = applicantService;
		this.documentService = documentService;
		this.assetStorageService = assetStorageService;
		this.followUpService = followUpService;
		this.waitlistService = waitlistService;
		this.applicantRepository = applicantRepository;
	}

	@GetMapping("/follow-ups/due")
	public List<ApplicantResponse> due(@RequestParam(required = false) LocalDate asOf,
			@RequestParam(required = false) Long ownerId) {
		return followUpService.due(asOf != null ? asOf : LocalDate.now(), ownerId).stream()
				.map(ApplicantResponse::from).toList();
	}

	@PostMapping("/{id}/follow-ups")
	@RequirePermission("STUDENT_MANAGE")
	public FollowUpResponse logFollowUp(@PathVariable Long id, @Valid @RequestBody LogFollowUpRequest request) {
		return FollowUpResponse.from(followUpService.log(id, request.followUpDate(), request.channel(),
				request.notes(), request.outcome(), request.nextFollowUpDate(), request.assignedUserId()));
	}

	@GetMapping("/{id}/follow-ups")
	public List<FollowUpResponse> followUps(@PathVariable Long id) {
		applicantRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No applicant with id " + id));
		return followUpService.list(id).stream().map(FollowUpResponse::from).toList();
	}

	@GetMapping("/waitlist")
	public WaitlistResponse waitlist(@RequestParam Long gradeLevelId, @RequestParam(required = false) Long academicYearId) {
		return WaitlistResponse.from(waitlistService.list(gradeLevelId, academicYearId));
	}

	@PatchMapping("/{id}/waitlist-position")
	@RequirePermission("STUDENT_MANAGE")
	public ApplicantResponse reorder(@PathVariable Long id, @Valid @RequestBody WaitlistPositionRequest request) {
		return ApplicantResponse.from(waitlistService.reorder(id, request.position()));
	}

	/** Records an uploaded file (the file itself goes through the asset upload first). */
	@PostMapping("/{id}/documents")
	@RequirePermission("STUDENT_DOCUMENT_MANAGE")
	public ApplicantDocumentFileResponse uploadDocument(@PathVariable Long id,
			@Valid @RequestBody ApplicantDocumentUploadRequest request) {
		return ApplicantDocumentFileResponse.from(documentService.upload(id, request.docType(),
				request.fileReference(), request.fileName(), request.mimeType()), assetStorageService);
	}

	@PatchMapping("/{id}/documents/{docId}/verify")
	@RequirePermission("STUDENT_DOCUMENT_MANAGE")
	public ApplicantDocumentFileResponse verifyDocument(@PathVariable Long id, @PathVariable Long docId,
			@Valid @RequestBody ApplicantDocumentVerifyRequest request) {
		return ApplicantDocumentFileResponse.from(documentService.verify(id, docId,
				EnumParam.parse(DocumentVerificationStatus.class, request.verificationStatus().toUpperCase()),
				request.reason()), assetStorageService);
	}

	/** Uploaded files (active first, superseded flagged). GET /{id}/documents stays the received checklist. */
	@GetMapping("/{id}/documents/files")
	public List<ApplicantDocumentFileResponse> documentFiles(@PathVariable Long id) {
		return documentService.list(id).stream()
				.map(d -> ApplicantDocumentFileResponse.from(d, assetStorageService)).toList();
	}

	@PutMapping("/{id}/assessment")
	@RequirePermission("STUDENT_MANAGE")
	public AssessmentResponse recordAssessment(@PathVariable Long id, @Valid @RequestBody UpsertAssessmentRequest request) {
		List<ApplicantAssessmentService.ComponentInput> components = request.components() == null ? List.of()
				: request.components().stream().map(c -> new ApplicantAssessmentService.ComponentInput(c.name(),
						c.score(), c.maxScore())).toList();
		return AssessmentResponse.from(assessmentService.upsert(id, request.assessedOn(), request.totalScore(),
				request.maxScore(), EnumParam.parse(ApplicantAssessment.Outcome.class, request.outcome().toUpperCase()),
				request.remarks(), components));
	}

	@GetMapping("/{id}/assessment")
	public AssessmentResponse assessment(@PathVariable Long id) {
		return AssessmentResponse.from(assessmentService.get(id));
	}

	/** Adds or corrects the guardian contact, which verification requires. */
	@PutMapping("/{id}/guardian-contact")
	@RequirePermission("STUDENT_MANAGE")
	public ApplicantResponse updateGuardianContact(@PathVariable Long id, @Valid @RequestBody UpdateGuardianContactRequest request) {
		return ApplicantResponse.from(applicantService.updateGuardianContact(id, request.guardianName(),
				request.guardianPhone(), request.guardianEmail()));
	}

	/** Informational only - never blocks conversion. */
	@PutMapping("/{id}/admission-fee")
	@RequirePermission("STUDENT_MANAGE")
	public ApplicantResponse recordAdmissionFee(@PathVariable Long id, @Valid @RequestBody RecordAdmissionFeeRequest request) {
		return ApplicantResponse.from(applicantService.recordAdmissionFee(id, request.amount(), request.mode(),
				request.reference(), request.paidOn()));
	}

	@GetMapping("/{id}/verification")
	public VerificationResponse verification(@PathVariable Long id) {
		Applicant applicant = applicantRepository.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + id));
		return VerificationResponse.from(applicant, verificationService.checklist(id));
	}

	@PostMapping("/{id}/verify")
	@RequirePermission("ADMISSION_VERIFY")
	public VerificationResponse verify(@PathVariable Long id, @Valid @RequestBody(required = false) VerifyApplicantRequest request) {
		Applicant applicant = verificationService.verify(id, request == null ? null : request.notes());
		return VerificationResponse.from(applicant, verificationService.checklist(id));
	}
}
