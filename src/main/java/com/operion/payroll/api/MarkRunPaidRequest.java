package com.operion.payroll.api;

import java.time.LocalDate;

import com.operion.payroll.PaymentMode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** mode is required unless historical is true (runs finalized before payment recording existed). */
public record MarkRunPaidRequest(@NotNull LocalDate paidOn, PaymentMode mode, @Size(max = 80) String referencePrefix,
		Boolean historical) {
}
