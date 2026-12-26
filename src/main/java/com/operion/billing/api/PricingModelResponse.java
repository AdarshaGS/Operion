package com.operion.billing.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import com.operion.billing.PricingModel;

public record PricingModelResponse(Long id, int version, String calculationMethod, BigDecimal minimumAnnualPrice, int termsPerYear,
		List<String> notes, List<Slab> slabs, Instant createdAt, String createdBy) {

	public record Slab(String label, int minStudents, Integer maxStudents, BigDecimal perStudentPerMonth, BigDecimal setupFee) {
	}

	public static PricingModelResponse from(PricingModel model, String createdByEmail) {
		List<String> notes = model.getNotes() == null || model.getNotes().isBlank() ? List.of()
				: Arrays.stream(model.getNotes().split("\n")).toList();
		List<Slab> slabs = model.getSlabs().stream()
				.map(s -> new Slab(s.getLabel(), s.getMinStudents(), s.getMaxStudents(), s.getPerStudentPerMonth(), s.getSetupFee()))
				.toList();
		return new PricingModelResponse(model.getId(), model.getVersion(), model.getCalculationMethod().name(),
				model.getMinimumAnnualPrice(), model.getTermsPerYear(), notes, slabs, model.getCreatedAt(), createdByEmail);
	}
}
