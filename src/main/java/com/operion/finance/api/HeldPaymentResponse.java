package com.operion.finance.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.finance.FeeService.HeldPayment;

/** A payment that can still be refunded or cancelled, as seen from one student. */
public record HeldPaymentResponse(Long paymentId, String receiptNumber, LocalDate paymentDate, String paymentMethod, BigDecimal remaining,
		BigDecimal paymentRemaining, boolean shared) {

	static HeldPaymentResponse from(HeldPayment held) {
		return new HeldPaymentResponse(held.payment().getId(), held.payment().getReceiptNumber(), held.payment().getPaymentDate(),
				held.payment().getPaymentMethod().name(), held.remaining(), held.paymentRemaining(), held.shared());
	}
}
