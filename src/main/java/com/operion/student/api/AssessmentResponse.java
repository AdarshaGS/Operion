package com.operion.student.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.student.ApplicantAssessmentService;

public record AssessmentResponse(Long id, Long applicantId, LocalDate assessedOn, BigDecimal totalScore,
		BigDecimal maxScore, String outcome, String remarks, Long assessedByUserId, List<Component> components) {

	public record Component(String name, BigDecimal score, BigDecimal maxScore) {
	}

	public static AssessmentResponse from(ApplicantAssessmentService.Result result) {
		var a = result.assessment();
		return new AssessmentResponse(a.getId(), a.getApplicant().getId(), a.getAssessedOn(), a.getTotalScore(),
				a.getMaxScore(), a.getOutcome().name(), a.getRemarks(), a.getAssessedByUserId(),
				result.components().stream().map(c -> new Component(c.getName(), c.getScore(), c.getMaxScore())).toList());
	}
}
