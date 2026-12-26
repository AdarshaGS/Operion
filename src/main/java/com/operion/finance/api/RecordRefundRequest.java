package com.operion.finance.api;

import java.math.BigDecimal;
import java.time.LocalDate;

/** {@code stillOwed} false also reduces the invoice by the refunded amount; missing means true, as before it existed. */
public record RecordRefundRequest(Long paymentId, Long invoiceId, BigDecimal amount, String reason, Long approvedBy, LocalDate refundDate,
		String proofFileReference, String proofFileName, Boolean stillOwed) {
}
