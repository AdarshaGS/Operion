package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.payroll.StaffLoanType;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateStaffLoanRequest(@NotNull Long staffProfileId, @NotNull StaffLoanType loanType,
		@NotNull @DecimalMax("9999999999.99") BigDecimal principal,
		@NotNull @DecimalMax("9999999999.99") BigDecimal monthlyInstallment, @NotNull LocalDate startMonth,
		@Size(max = 255) String note) {
}
