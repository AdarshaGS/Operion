package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** One structure for many staff. Never pays arrears. skipStaffWithStructure defaults to true when omitted. */
public record BulkSalaryStructureRequest(@NotEmpty @Size(max = 500) List<@NotNull Long> staffProfileIds,
		@NotNull LocalDate effectiveFrom, @NotNull @DecimalMax("999999999999.99") BigDecimal basicAmount,
		@Valid List<CreateSalaryStructureRequest.Line> lines, Boolean skipStaffWithStructure) {
}
