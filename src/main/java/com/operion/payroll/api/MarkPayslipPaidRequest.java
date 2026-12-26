package com.operion.payroll.api;

import java.time.LocalDate;

import com.operion.payroll.PaymentMode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MarkPayslipPaidRequest(@NotNull LocalDate paidOn, @NotNull PaymentMode mode,
		@Size(max = 100) String reference) {
}
