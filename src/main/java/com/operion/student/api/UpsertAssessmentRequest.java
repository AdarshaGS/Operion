package com.operion.student.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Totals are optional when components are given (they are then summed server-side). */
public record UpsertAssessmentRequest(LocalDate assessedOn, BigDecimal totalScore, BigDecimal maxScore,
		@NotBlank String outcome, @Size(max = 1000) String remarks, @Valid @Size(max = 20) List<Component> components) {

	public record Component(@NotBlank @Size(max = 100) String name, BigDecimal score, BigDecimal maxScore) {
	}
}
