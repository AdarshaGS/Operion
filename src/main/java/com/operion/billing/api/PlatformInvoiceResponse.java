package com.operion.billing.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.operion.billing.IndianState;
import com.operion.billing.PlatformInvoice;
import com.operion.billing.PlatformInvoiceLine;
import com.operion.billing.PlatformInvoiceService.RecipientSnapshot;
import com.operion.billing.PlatformInvoiceService.SupplierSnapshot;
import com.operion.document.pdf.MoneyText;

/**
 * A platform invoice or credit note. {@code lines}, {@code supplier} and {@code recipient} are only filled by {@link #detail}
 * (single-document reads); list responses ({@link #from}) leave them null because the lines are not loaded there.
 */
public record PlatformInvoiceResponse(
		Long id,
		Long organisationId,
		Long subscriptionId,
		LocalDate periodStart,
		LocalDate periodEnd,
		Integer studentCountAtBilling,
		BigDecimal amount,
		String status,
		Instant issuedAt,
		LocalDate dueDate,
		Instant paidAt,
		String documentType,
		String invoiceNumber,
		boolean legacy,
		String financialYear,
		LocalDate invoiceDate,
		String placeOfSupply,
		String placeOfSupplyName,
		String supplyType,
		String currency,
		BigDecimal taxableTotal,
		BigDecimal cgstTotal,
		BigDecimal sgstTotal,
		BigDecimal igstTotal,
		BigDecimal roundOff,
		String amountInWords,
		Long version,
		String poNumber,
		String notes,
		Long originalInvoiceId,
		String originalInvoiceNumber,
		Long correctedFromId,
		String cancelReason,
		Instant cancelledAt,
		List<Line> lines,
		SupplierSnapshot supplier,
		RecipientSnapshot recipient) {

	public record Line(int lineNo, String description, String sac, BigDecimal quantity, BigDecimal unitPrice, BigDecimal discount,
			BigDecimal gstRate, BigDecimal taxableValue, BigDecimal cgst, BigDecimal sgst, BigDecimal igst, BigDecimal lineTotal) {

		static Line from(PlatformInvoiceLine l) {
			return new Line(l.getLineNo(), l.getDescription(), l.getSac(), l.getQuantity(), l.getUnitPrice(), l.getDiscount(), l.getGstRate(),
					l.getTaxableValue(), l.getCgst(), l.getSgst(), l.getIgst(), l.getLineTotal());
		}
	}

	/** Summary form for lists: no lines, no snapshots (safe on invoices whose lines are not loaded). */
	public static PlatformInvoiceResponse from(PlatformInvoice invoice) {
		return build(invoice, null, null, null, null);
	}

	/** Full form; the invoice's lines must be loaded. {@code supplier}/{@code recipient} are the parsed snapshots (null for drafts/legacy). */
	public static PlatformInvoiceResponse detail(PlatformInvoice invoice, SupplierSnapshot supplier, RecipientSnapshot recipient,
			String originalInvoiceNumber) {
		return build(invoice, invoice.getLines().stream().map(Line::from).toList(), supplier, recipient, originalInvoiceNumber);
	}

	private static PlatformInvoiceResponse build(PlatformInvoice i, List<Line> lines, SupplierSnapshot supplier, RecipientSnapshot recipient,
			String originalInvoiceNumber) {
		String placeName = i.getPlaceOfSupply() == null ? null
				: IndianState.fromCode(i.getPlaceOfSupply()).map(IndianState::displayName).orElse(null);
		return new PlatformInvoiceResponse(
				i.getId(),
				i.getOrganisation().getId(),
				i.getSubscription().getId(),
				i.getPeriodStart(),
				i.getPeriodEnd(),
				i.getStudentCountAtBilling(),
				i.getAmount(),
				i.getStatus().name(),
				i.getIssuedAt(),
				i.getDueDate(),
				i.getPaidAt(),
				i.getDocumentType().name(),
				i.getInvoiceNumber(),
				i.isLegacy(),
				i.getFinancialYear(),
				i.getInvoiceDate(),
				i.getPlaceOfSupply(),
				placeName,
				i.getSupplyType() == null ? null : i.getSupplyType().name(),
				i.getCurrency(),
				i.getTaxableTotal(),
				i.getCgstTotal(),
				i.getSgstTotal(),
				i.getIgstTotal(),
				i.getRoundOff(),
				i.getAmount() == null ? null : MoneyText.inWords(i.getAmount(), i.getCurrency()),
				i.getVersion(),
				i.getPoNumber(),
				i.getNotes(),
				i.getOriginalInvoiceId(),
				originalInvoiceNumber,
				i.getCorrectedFromId(),
				i.getCancelReason(),
				i.getCancelledAt(),
				lines,
				supplier,
				recipient);
	}
}
