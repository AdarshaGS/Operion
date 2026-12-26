package com.operion.billing.api;

import java.util.List;

import com.operion.billing.BillingService;
import com.operion.billing.PlatformDocumentType;
import com.operion.billing.PlatformInvoice;
import com.operion.billing.PlatformInvoicePdfService;
import com.operion.billing.PlatformInvoiceService;
import com.operion.billing.PlatformInvoiceStatus;
import com.operion.document.pdf.PdfResponses;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Platform GST invoices and credit notes. Auth is the platform JWT interceptor on /api/v1/platform/**. */
@RestController
public class PlatformInvoiceController {

	private final BillingService billingService;
	private final PlatformInvoiceService invoiceService;
	private final PlatformInvoicePdfService pdfService;

	public PlatformInvoiceController(BillingService billingService, PlatformInvoiceService invoiceService, PlatformInvoicePdfService pdfService) {
		this.billingService = billingService;
		this.invoiceService = invoiceService;
		this.pdfService = pdfService;
	}

	/** Creates a DRAFT with one pre-filled line; the amount is the pre-tax value. */
	@PostMapping("/api/v1/platform/organisations/{organisationId}/invoices/generate")
	public PlatformInvoiceResponse generate(@PathVariable Long organisationId, @RequestBody GenerateInvoiceRequest request) {
		PlatformInvoice draft = billingService.generateInvoice(organisationId, request.periodStart(), request.periodEnd(), request.dueDate(),
				request.amount());
		return detail(invoiceService.get(draft.getId()));
	}

	@GetMapping("/api/v1/platform/organisations/{organisationId}/invoices")
	public List<PlatformInvoiceResponse> history(@PathVariable Long organisationId) {
		return billingService.invoiceHistory(organisationId).stream().map(PlatformInvoiceResponse::from).toList();
	}

	/** Cross-org listing for the platform dashboard; both filters optional. Lines are not included. */
	@GetMapping("/api/v1/platform/invoices")
	public List<PlatformInvoiceResponse> all(@RequestParam(required = false) PlatformDocumentType type,
			@RequestParam(required = false) PlatformInvoiceStatus status) {
		return invoiceService.list(type, status).stream().map(PlatformInvoiceResponse::from).toList();
	}

	@GetMapping("/api/v1/platform/invoices/{id}")
	public PlatformInvoiceResponse get(@PathVariable Long id) {
		return detail(invoiceService.get(id));
	}

	@PutMapping("/api/v1/platform/invoices/{id}")
	public PlatformInvoiceResponse saveDraft(@PathVariable Long id, @Valid @RequestBody SaveDraftRequest request) {
		return detail(invoiceService.saveDraft(id, request));
	}

	@DeleteMapping("/api/v1/platform/invoices/{id}")
	public ResponseEntity<Void> deleteDraft(@PathVariable Long id) {
		invoiceService.deleteDraft(id);
		return ResponseEntity.noContent().build();
	}

	@PostMapping("/api/v1/platform/invoices/{id}/issue")
	public PlatformInvoiceResponse issue(@PathVariable Long id) {
		return detail(invoiceService.issue(id));
	}

	@PostMapping("/api/v1/platform/invoices/{id}/correct")
	public CorrectionResponse correct(@PathVariable Long id, @Valid @RequestBody CorrectInvoiceRequest request) {
		PlatformInvoiceService.CorrectionResult result = invoiceService.correct(id, request.reason());
		return new CorrectionResponse(detail(result.creditNote()), detail(result.newDraft()));
	}

	@PostMapping("/api/v1/platform/invoices/{id}/mark-paid")
	public PlatformInvoiceResponse markPaid(@PathVariable Long id) {
		invoiceService.markPaid(id);
		return detail(invoiceService.get(id));
	}

	@GetMapping("/api/v1/platform/invoices/{id}/pdf")
	public ResponseEntity<byte[]> pdf(@PathVariable Long id) {
		PlatformInvoicePdfService.PdfDocument doc = pdfService.render(id);
		return PdfResponses.attachment(doc.bytes(), doc.fileName());
	}

	private PlatformInvoiceResponse detail(PlatformInvoice invoice) {
		String originalNumber = invoice.getOriginalInvoiceId() == null ? null : invoiceService.get(invoice.getOriginalInvoiceId()).getInvoiceNumber();
		return PlatformInvoiceResponse.detail(invoice, invoiceService.supplierOf(invoice), invoiceService.recipientOf(invoice), originalNumber);
	}
}
