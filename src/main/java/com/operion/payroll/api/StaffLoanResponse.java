package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.payroll.StaffLoan;
import com.operion.payroll.StaffLoanRecovery;

/** recoveries is empty on the list endpoint and filled on the detail one. */
public record StaffLoanResponse(Long id, Long staffProfileId, String staffName, String employeeCode, String loanType,
		BigDecimal principal, BigDecimal monthlyInstallment, LocalDate startMonth, String status,
		BigDecimal recoveredAmount, BigDecimal outstanding, String note, String closeNote, Instant createdAt,
		List<Recovery> recoveries) {

	public record Recovery(Long id, Long payrollRunId, Long payslipId, BigDecimal amount, LocalDate recoveryMonth) {
	}

	static StaffLoanResponse from(StaffLoan loan, List<StaffLoanRecovery> recoveries) {
		var person = loan.getStaffProfile().getPerson();
		String name = (person.getFirstName() + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
		return new StaffLoanResponse(loan.getId(), loan.getStaffProfile().getId(), name,
				loan.getStaffProfile().getEmployeeCode(), loan.getLoanType().name(), loan.getPrincipal(),
				loan.getMonthlyInstallment(), loan.getStartMonth(), loan.getStatus().name(), loan.getRecoveredAmount(),
				loan.outstanding(), loan.getNote(), loan.getCloseNote(), loan.getCreatedAt(),
				recoveries.stream().map(r -> new Recovery(r.getId(), r.getPayrollRun().getId(), r.getPayslip().getId(),
						r.getAmount(), r.getRecoveryMonth())).toList());
	}
}
