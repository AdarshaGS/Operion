package com.operion.hostel.api;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.finance.Invoice;

public record OpenInvoiceResponse(Long invoiceId, String invoiceNumber, LocalDate dueDate, BigDecimal outstanding) {

	static OpenInvoiceResponse from(Invoice invoice) {
		return new OpenInvoiceResponse(invoice.getId(), invoice.getInvoiceNumber(), invoice.getDueDate(), invoice.getOutstanding());
	}
}
