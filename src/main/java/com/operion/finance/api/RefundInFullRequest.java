package com.operion.finance.api;

import java.math.BigDecimal;
import java.time.LocalDate;

/** {@code expectedAmount} is the amount the user was shown; {@code stillOwed} false also reduces the invoices by it. */
public record RefundInFullRequest(Long paymentId, Long studentEnrollmentId, BigDecimal expectedAmount, String reason, Long approvedBy,
		LocalDate refundDate, Boolean stillOwed) {
}
