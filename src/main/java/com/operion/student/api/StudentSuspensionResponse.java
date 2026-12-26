package com.operion.student.api;

import java.time.Instant;
import java.time.LocalDate;

import com.operion.student.StudentSuspension;

public record StudentSuspensionResponse(
		Long id, Long studentId, String kind, LocalDate fromDate, LocalDate toDate, String reason, Long approvedBy,
		LocalDate endedOn, boolean activeToday, Instant createdAt) {

	static StudentSuspensionResponse from(StudentSuspension s) {
		return new StudentSuspensionResponse(s.getId(), s.getStudent().getId(), s.getKind().name(), s.getFromDate(),
				s.getToDate(), s.getReason(), s.getApprovedBy(), s.getEndedOn(), s.coversDate(LocalDate.now()),
				s.getCreatedAt());
	}
}
