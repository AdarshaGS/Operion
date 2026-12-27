package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.payroll.SalaryRaiseService;

public record RaiseCandidateResponse(Long staffProfileId, String name, String employeeCode, String designation, BigDecimal currentBasic,
		LocalDate currentEffectiveFrom, String blockedReason) {

	static RaiseCandidateResponse from(SalaryRaiseService.Candidate c) {
		return new RaiseCandidateResponse(c.staffProfileId(), c.name(), c.employeeCode(), c.designation(), c.currentBasic(),
				c.currentEffectiveFrom(), c.blockedReason());
	}
}
