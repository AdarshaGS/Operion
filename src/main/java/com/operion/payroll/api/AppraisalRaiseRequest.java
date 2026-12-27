package com.operion.payroll.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Raises for up to 500 people from one closed cycle. The amounts are checked by the service, which names the person it refuses. */
public record AppraisalRaiseRequest(@NotNull Long cycleId, @NotNull LocalDate effectiveFrom, Boolean payArrears,
		@NotNull @Size(min = 1, max = 500) List<@Valid @NotNull Row> raises) {

	/** {@code currentBasic} is only compared with the stored basic; {@code overrideReason} counts only for someone not eligible. */
	public record Row(@NotNull Long personId, BigDecimal currentBasic, BigDecimal newBasic, String overrideReason) {
	}
}
