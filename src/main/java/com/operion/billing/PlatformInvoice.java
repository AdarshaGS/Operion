package com.operion.billing;

import com.operion.common.persistence.PlatformPlane;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import com.operion.common.BaseEntity;
import com.operion.organisation.Organisation;
import com.operion.common.InvalidRequestException;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * The platform's own bill to a school for a subscription period - distinct from
 * finance.Invoice, which is a school's per-student fee invoice to its own families.
 * studentCountAtBilling is a snapshot taken live off the enrollment count at generation
 * time, not a separately-tracked Usage entity - see the module design notes for why a
 * standalone usage table isn't earning its keep yet at annual, non-prorated pricing.
 * Payment collection itself (a gateway integration) is out of scope - markPaid is a
 * manual platform-admin action.
 */
@Getter
@Entity
@Table(name = "platform_invoices")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PlatformInvoice extends BaseEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "organisation_id")
	private Organisation organisation;

	@ManyToOne(optional = false)
	@JoinColumn(name = "subscription_id")
	private Subscription subscription;

	@Column(name = "period_start", nullable = false)
	private LocalDate periodStart;

	@Column(name = "period_end", nullable = false)
	private LocalDate periodEnd;

	@Column(name = "student_count_at_billing", nullable = false)
	private Integer studentCountAtBilling;

	@Column(nullable = false)
	private BigDecimal amount;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private PlatformInvoiceStatus status;

	@Column(name = "issued_at")
	private Instant issuedAt;

	@Column(name = "due_date", nullable = false)
	private LocalDate dueDate;

	/** Nullable - null until markPaid. */
	@Column(name = "paid_at")
	private Instant paidAt;

	@Enumerated(EnumType.STRING)
	@Column(name = "document_type", nullable = false, length = 20)
	private PlatformDocumentType documentType = PlatformDocumentType.INVOICE;

	/** True for rows that predate GST invoicing: still markable paid, no PDF, no Correct. */
	@Column(nullable = false)
	private boolean legacy;

	@Column(name = "invoice_number", length = 16)
	private String invoiceNumber;

	@Column(name = "financial_year", length = 5, columnDefinition = "char(5)")
	private String financialYear;

	@Column(name = "sequence_no")
	private Integer sequenceNo;

	@Column(name = "invoice_date")
	private LocalDate invoiceDate;

	@Column(name = "place_of_supply", length = 2, columnDefinition = "char(2)")
	private String placeOfSupply;

	@Enumerated(EnumType.STRING)
	@Column(name = "supply_type", length = 10)
	private SupplyType supplyType;

	@Column(length = 3, columnDefinition = "char(3)")
	private String currency = "INR";

	@Column(name = "taxable_total", precision = 12, scale = 2)
	private BigDecimal taxableTotal;

	@Column(name = "cgst_total", precision = 12, scale = 2)
	private BigDecimal cgstTotal;

	@Column(name = "sgst_total", precision = 12, scale = 2)
	private BigDecimal sgstTotal;

	@Column(name = "igst_total", precision = 12, scale = 2)
	private BigDecimal igstTotal;

	@Column(name = "round_off", precision = 12, scale = 2)
	private BigDecimal roundOff;

	@Column(name = "supplier_snapshot", columnDefinition = "text")
	private String supplierSnapshot;

	@Column(name = "recipient_snapshot", columnDefinition = "text")
	private String recipientSnapshot;

	/** For a credit note: the invoice it reverses. */
	@Column(name = "original_invoice_id")
	private Long originalInvoiceId;

	/** For a replacement draft: the cancelled invoice it was created from. */
	@Column(name = "corrected_from_id")
	private Long correctedFromId;

	@Column(name = "cancel_reason", length = 500)
	private String cancelReason;

	@Column(name = "cancelled_at")
	private Instant cancelledAt;

	@Column(length = 1000)
	private String notes;

	@Column(name = "po_number", length = 100)
	private String poNumber;

	@Version
	@Column(nullable = false)
	private Long version;

	@OneToMany(mappedBy = "invoice", cascade = CascadeType.ALL, orphanRemoval = true)
	@OrderBy("lineNo ASC")
	private List<PlatformInvoiceLine> lines = new ArrayList<>();

	/** TODO(B3): the legacy constructor still creates an ISSUED, un-numbered row; B3 replaces it with {@link #newDraft}. */
	public PlatformInvoice(Organisation organisation, Subscription subscription, LocalDate periodStart, LocalDate periodEnd,
			Integer studentCountAtBilling, BigDecimal amount, LocalDate dueDate) {
		this.organisation = organisation;
		this.subscription = subscription;
		this.periodStart = periodStart;
		this.periodEnd = periodEnd;
		this.studentCountAtBilling = studentCountAtBilling;
		this.amount = amount;
		this.status = PlatformInvoiceStatus.ISSUED;
		this.issuedAt = Instant.now();
		this.dueDate = dueDate;
	}

	public static PlatformInvoice newDraft(Organisation organisation, Subscription subscription, LocalDate periodStart, LocalDate periodEnd,
			Integer studentCountAtBilling, LocalDate dueDate) {
		PlatformInvoice invoice = new PlatformInvoice(organisation, subscription, periodStart, periodEnd, studentCountAtBilling,
				BigDecimal.ZERO.setScale(2), dueDate);
		invoice.status = PlatformInvoiceStatus.DRAFT;
		invoice.issuedAt = null;
		return invoice;
	}

	/** A credit note reversing {@code original} in full. Starts as a draft so the caller can copy lines, apply totals and {@link #issue}; reason goes in the notes. */
	public static PlatformInvoice newCreditNote(PlatformInvoice original, String reason) {
		PlatformInvoice note = newDraft(original.organisation, original.subscription, original.periodStart, original.periodEnd,
				original.studentCountAtBilling, original.dueDate);
		note.documentType = PlatformDocumentType.CREDIT_NOTE;
		note.originalInvoiceId = original.getId();
		note.placeOfSupply = original.placeOfSupply;
		note.poNumber = original.poNumber;
		note.notes = reason;
		return note;
	}

	public boolean isDraft() {
		return status == PlatformInvoiceStatus.DRAFT;
	}

	private void requireDraft() {
		if (status != PlatformInvoiceStatus.DRAFT) {
			throw new InvalidRequestException("Only a draft invoice can be edited; this one is " + status);
		}
	}

	public void updateDraft(LocalDate periodStart, LocalDate periodEnd, LocalDate dueDate, String poNumber, String notes) {
		requireDraft();
		this.periodStart = periodStart;
		this.periodEnd = periodEnd;
		this.dueDate = dueDate;
		this.poNumber = poNumber;
		this.notes = notes;
	}

	/** Replaces every line (orphan removal deletes the old ones) and re-applies computed amounts and totals. */
	public void replaceLines(List<PlatformInvoiceLine> newLines, GstCalculator.Result computed) {
		requireDraft();
		lines.clear();
		lines.addAll(newLines);
		applyComputed(computed);
	}

	/** Recomputes line amounts/totals from the current lines in place (draft only). */
	public void applyComputed(GstCalculator.Result computed) {
		requireDraft();
		for (int i = 0; i < lines.size(); i++) {
			lines.get(i).applyComputed(computed.lines().get(i));
		}
		this.supplyType = computed.supplyType();
		this.taxableTotal = computed.taxableTotal();
		this.cgstTotal = computed.cgstTotal();
		this.sgstTotal = computed.sgstTotal();
		this.igstTotal = computed.igstTotal();
		this.roundOff = computed.roundOff();
		this.amount = computed.grandTotal();
	}

	public void setPlaceOfSupply(String placeOfSupply) {
		requireDraft();
		this.placeOfSupply = placeOfSupply;
	}

	public void setCorrectedFromId(Long correctedFromId) {
		requireDraft();
		this.correctedFromId = correctedFromId;
	}

	/** DRAFT -> ISSUED: assigns the number and freezes the snapshots. Totals must already be applied. */
	public void issue(String invoiceNumber, String financialYear, int sequenceNo, LocalDate invoiceDate, Instant issuedAt, String supplierSnapshot,
			String recipientSnapshot) {
		requireDraft();
		this.invoiceNumber = invoiceNumber;
		this.financialYear = financialYear;
		this.sequenceNo = sequenceNo;
		this.invoiceDate = invoiceDate;
		this.issuedAt = issuedAt;
		this.supplierSnapshot = supplierSnapshot;
		this.recipientSnapshot = recipientSnapshot;
		this.status = PlatformInvoiceStatus.ISSUED;
	}

	/** ISSUED (non-legacy) -> CANCELLED, as part of a correction. */
	public void cancel(String reason, Instant at) {
		if (status != PlatformInvoiceStatus.ISSUED || legacy) {
			throw new InvalidRequestException("Only an issued GST invoice can be cancelled");
		}
		this.status = PlatformInvoiceStatus.CANCELLED;
		this.cancelReason = reason;
		this.cancelledAt = at;
	}

	public void markPaid(Instant paidAt) {
		if (status == PlatformInvoiceStatus.PAID) {
			throw new IllegalStateException("Invoice is already paid");
		}
		if (status == PlatformInvoiceStatus.DRAFT || status == PlatformInvoiceStatus.CANCELLED
				|| documentType == PlatformDocumentType.CREDIT_NOTE) {
			throw new InvalidRequestException("A " + (documentType == PlatformDocumentType.CREDIT_NOTE ? "credit note" : status.name().toLowerCase())
					+ " invoice cannot be marked paid");
		}
		this.status = PlatformInvoiceStatus.PAID;
		this.paidAt = paidAt;
	}
}
