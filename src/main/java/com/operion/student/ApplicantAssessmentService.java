package com.operion.student;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Records the entrance assessment of an applicant (one per applicant, re-recording replaces it, audited). */
@Service
public class ApplicantAssessmentService {

	/** WAITLISTED and OFFERED are included so a required PASS can still be recorded for the WAITLISTED -> OFFERED gate. */
	private static final java.util.Set<ApplicantStatus> ASSESSMENT_STATUSES = java.util.EnumSet.of(
			ApplicantStatus.APPLICATION, ApplicantStatus.ASSESSMENT, ApplicantStatus.WAITLISTED, ApplicantStatus.OFFERED);

	private static final BigDecimal MAX_VALUE = new BigDecimal("999999.99");

	public record ComponentInput(String name, BigDecimal score, BigDecimal maxScore) {
	}

	public record Result(ApplicantAssessment assessment, List<ApplicantAssessmentComponent> components) {
	}

	private final ApplicantRepository applicantRepository;
	private final ApplicantAssessmentRepository assessmentRepository;
	private final ApplicantAssessmentComponentRepository componentRepository;
	private final AuditLogService auditLogService;

	public ApplicantAssessmentService(ApplicantRepository applicantRepository,
			ApplicantAssessmentRepository assessmentRepository,
			ApplicantAssessmentComponentRepository componentRepository, AuditLogService auditLogService) {
		this.applicantRepository = applicantRepository;
		this.assessmentRepository = assessmentRepository;
		this.componentRepository = componentRepository;
		this.auditLogService = auditLogService;
	}

	/**
	 * Creates or replaces the assessment. Allowed while the applicant is at APPLICATION, ASSESSMENT, WAITLISTED or OFFERED. When components
	 * are given the totals are their sums (any supplied totals are ignored); otherwise totalScore/maxScore are used.
	 */
	@Transactional
	public Result upsert(Long applicantId, LocalDate assessedOn, BigDecimal totalScore, BigDecimal maxScore,
			ApplicantAssessment.Outcome outcome, String remarks, List<ComponentInput> components) {
		Applicant applicant = applicantRepository.findByIdForUpdate(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		if (!ASSESSMENT_STATUSES.contains(applicant.getStatus())) {
			throw new IllegalStateException("An assessment can only be recorded while the applicant is at APPLICATION, ASSESSMENT, WAITLISTED or OFFERED");
		}
		if (outcome == null) {
			throw new InvalidRequestException("Assessment outcome is required");
		}
		LocalDate date = assessedOn != null ? assessedOn : LocalDate.now();
		if (date.isAfter(LocalDate.now().plusDays(1))) {
			throw new InvalidRequestException("Assessment date must not be in the future");
		}
		if (remarks != null && remarks.trim().length() > 1000) {
			throw new InvalidRequestException("Remarks must be at most 1000 characters");
		}
		List<ComponentInput> parts = components == null ? List.of() : components;
		BigDecimal total = totalScore;
		BigDecimal max = maxScore;
		if (!parts.isEmpty()) {
			if (parts.size() > 20) {
				throw new InvalidRequestException("At most 20 assessment components are allowed");
			}
			total = BigDecimal.ZERO;
			max = BigDecimal.ZERO;
			for (ComponentInput part : parts) {
				if (part == null || part.name() == null || part.name().isBlank() || part.name().trim().length() > 100) {
					throw new InvalidRequestException("Each component needs a name of at most 100 characters");
				}
				validateScores(part.score(), part.maxScore(), "Component " + part.name().trim());
				total = total.add(part.score());
				max = max.add(part.maxScore());
			}
		}
		validateScores(total, max, "Assessment");

		ApplicantAssessment assessment = assessmentRepository.findByApplicantId(applicantId)
				.orElseGet(() -> new ApplicantAssessment(applicant));
		String before = assessment.getId() == null ? null : assessment.getOutcome() + " " + assessment.getTotalScore()
				+ "/" + assessment.getMaxScore();
		assessment.record(date, total, max, outcome, remarks == null || remarks.isBlank() ? null : remarks.trim(),
				TenantContext.getActorId());
		ApplicantAssessment saved = assessmentRepository.save(assessment);
		componentRepository.deleteByAssessmentId(saved.getId());
		componentRepository.flush();
		List<ApplicantAssessmentComponent> savedParts = componentRepository.saveAll(parts.stream()
				.map(p -> new ApplicantAssessmentComponent(saved, p.name().trim(), p.score(), p.maxScore())).toList());
		if (applicant.isVerified()) {
			applicant.clearVerification();
			applicantRepository.save(applicant);
			auditLogService.record("Applicant", applicantId, "APPLICANT_VERIFICATION_CLEARED", null, "assessment changed");
		}
		auditLogService.record("Applicant", applicantId, "APPLICANT_ASSESSMENT_RECORDED", before,
				outcome + " " + total + "/" + max);
		return new Result(saved, savedParts);
	}

	public Result get(Long applicantId) {
		applicantRepository.findById(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No applicant with id " + applicantId));
		ApplicantAssessment assessment = assessmentRepository.findByApplicantId(applicantId)
				.orElseThrow(() -> new IllegalArgumentException("No assessment recorded for applicant " + applicantId));
		return new Result(assessment, componentRepository.findByAssessmentIdOrderByIdAsc(assessment.getId()));
	}

	private static void validateScores(BigDecimal score, BigDecimal max, String what) {
		if (score == null || max == null) {
			throw new InvalidRequestException(what + " score and max score are required");
		}
		if (score.signum() < 0 || max.signum() <= 0) {
			throw new InvalidRequestException(what + " score must not be negative and max score must be positive");
		}
		if (score.compareTo(max) > 0) {
			throw new InvalidRequestException(what + " score must not exceed its max score");
		}
		if (score.scale() > 2 || max.scale() > 2 || max.compareTo(MAX_VALUE) > 0) {
			throw new InvalidRequestException(what + " scores must have at most 2 decimals and be below 1,000,000");
		}
	}
}
