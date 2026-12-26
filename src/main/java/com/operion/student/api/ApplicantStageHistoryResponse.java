package com.operion.student.api;

import java.time.Instant;

import com.operion.student.ApplicantStageHistory;

public record ApplicantStageHistoryResponse(Long id, String fromStatus, String toStatus, String reason, String notes,
		Long changedByUserId, Instant changedAt) {

	static ApplicantStageHistoryResponse from(ApplicantStageHistory h) {
		return new ApplicantStageHistoryResponse(h.getId(), h.getFromStatus() == null ? null : h.getFromStatus().name(),
				h.getToStatus().name(), h.getReason(), h.getNotes(), h.getChangedByUserId(), h.getChangedAt());
	}
}
