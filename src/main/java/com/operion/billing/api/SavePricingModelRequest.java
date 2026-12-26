package com.operion.billing.api;

import java.math.BigDecimal;
import java.util.List;

public record SavePricingModelRequest(String calculationMethod, BigDecimal minimumAnnualPrice, Integer termsPerYear,
		List<String> notes, List<Slab> slabs) {

	public record Slab(String label, Integer minStudents, Integer maxStudents, BigDecimal perStudentPerMonth, BigDecimal setupFee) {
	}
}
