package com.operion.student.api;

import java.time.Instant;
import java.time.LocalDate;

import com.operion.student.ApplicantFollowUp;

public record FollowUpResponse(Long id, Long applicantId, LocalDate followUpDate, String channel, String notes,
		String outcome, LocalDate nextFollowUpDate, Long assignedUserId, Long createdBy, Instant createdAt) {

	static FollowUpResponse from(ApplicantFollowUp f) {
		return new FollowUpResponse(f.getId(), f.getApplicant().getId(), f.getFollowUpDate(), f.getChannel().name(),
				f.getNotes(), f.getOutcome(), f.getNextFollowUpDate(), f.getAssignedUserId(), f.getCreatedBy(),
				f.getCreatedAt());
	}
}
