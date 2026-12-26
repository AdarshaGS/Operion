package com.operion.payroll.api;

import java.util.List;

import com.operion.payroll.SalaryService;

public record BulkSalaryStructureResponse(int created, List<Skipped> skipped) {

	public record Skipped(Long staffProfileId, String reason) {
	}

	static BulkSalaryStructureResponse from(SalaryService.BulkResult result) {
		return new BulkSalaryStructureResponse(result.created(),
				result.skipped().stream().map(skip -> new Skipped(skip.staffProfileId(), skip.reason())).toList());
	}
}
