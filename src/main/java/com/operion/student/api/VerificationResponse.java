package com.operion.student.api;

import java.time.Instant;
import java.util.List;

import com.operion.student.Applicant;
import com.operion.student.ApplicantVerificationService;

public record VerificationResponse(boolean verified, Instant verifiedAt, Long verifiedByUserId, String notes,
		boolean allPassed, List<ApplicantVerificationService.Item> items) {

	public static VerificationResponse from(Applicant applicant, ApplicantVerificationService.Checklist checklist) {
		return new VerificationResponse(applicant.isVerified(), applicant.getVerifiedAt(),
				applicant.getVerifiedByUserId(), applicant.getVerificationNotes(), checklist.allPassed(),
				checklist.items());
	}
}
