package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A raise that is not tied to an appraisal, for up to 500 staff. */
public record SalaryRaiseRequest(@NotNull LocalDate effectiveFrom, Boolean payArrears,
		@NotNull @Size(min = 1, max = 500) List<@Valid @NotNull Row> raises) {

	public record Row(@NotNull Long staffProfileId, BigDecimal currentBasic, BigDecimal newBasic) {
	}
}
