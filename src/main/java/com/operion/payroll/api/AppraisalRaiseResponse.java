package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.AppraisalRaiseService;

public record AppraisalRaiseResponse(Long personId, String name, String employeeCode, String designation, String groupName,
		Double managerRating, Boolean eligible, List<String> reasons, String blockedReason, boolean callerIsOwner, BigDecimal raisePercent,
		BigDecimal currentBasic, LocalDate currentEffectiveFrom, Applied applied) {

	public record Applied(BigDecimal oldBasic, BigDecimal newBasic, LocalDate effectiveFrom, Instant appliedAt, String overrideReason) {
	}

	public record Candidates(boolean closed, boolean callerIsOwner, List<AppraisalRaiseResponse> candidates) {
	}

	static AppraisalRaiseResponse from(AppraisalRaiseService.Candidate c) {
		AppraisalRaiseService.Applied a = c.applied();
		return new AppraisalRaiseResponse(c.personId(), c.name(), c.employeeCode(), c.designation(), c.groupName(), c.managerRating(),
				c.eligible(), c.reasons(), c.blockedReason(), c.callerIsOwner(), c.raisePercent(), c.currentBasic(), c.currentEffectiveFrom(),
				a == null ? null : new Applied(a.oldBasic(), a.newBasic(), a.effectiveFrom(), a.appliedAt(), a.overrideReason()));
	}

	static Candidates from(AppraisalRaiseService.Candidates all) {
		return new Candidates(all.closed(), all.callerIsOwner(), all.candidates().stream().map(AppraisalRaiseResponse::from).toList());
	}
}
