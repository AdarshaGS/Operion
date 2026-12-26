package com.operion.billing;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.operion.billing.PlatformInvoiceService.RecipientSnapshot;
import com.operion.billing.PlatformInvoiceService.SupplierSnapshot;
import com.operion.common.InvalidRequestException;
import com.operion.document.pdf.DocumentHtmlRenderer;
import com.operion.document.pdf.MoneyText;
import com.operion.document.pdf.PdfRenderer;
import org.springframework.stereotype.Service;

/**
 * Renders an issued platform invoice or credit note as a GST tax invoice PDF. Uses only the snapshots frozen at issue, never the
 * current company/school profiles, so a reprint after a profile edit is identical to the original.
 */
@Service
public class PlatformInvoicePdfService {

	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd MMM yyyy", Locale.ENGLISH);

	public record PdfDocument(byte[] bytes, String fileName) {
	}

	/** One printed line, already formatted. */
	public record Row(int no, String description, String sac, String quantity, String rate, String discount, String taxable, String gstRate,
			String halfRate, String cgst, String sgst, String igst, String total) {
	}

	public record Party(String name, String address, String gstin, String pan, String contact) {
	}

	public record View(String title, boolean creditNote, boolean intra, String number, String date, String dueDate, String placeOfSupply,
			String poNumber, Party supplier, Party recipient, String againstNumber, String againstDate, String reason, List<Row> rows,
			String taxable, String cgst, String sgst, String igst, String roundOff, String grandTotal, String amountInWords, String notes,
			String bankName, String bankAccount, String bankIfsc, String bankBranch, String footer, String signatory, String logo) {
	}

	private final PlatformInvoiceService invoiceService;
	private final DocumentHtmlRenderer htmlRenderer;
	private final PdfRenderer pdfRenderer;

	public PlatformInvoicePdfService(PlatformInvoiceService invoiceService, DocumentHtmlRenderer htmlRenderer, PdfRenderer pdfRenderer) {
		this.invoiceService = invoiceService;
		this.htmlRenderer = htmlRenderer;
		this.pdfRenderer = pdfRenderer;
	}

	public PdfDocument render(Long invoiceId) {
		PlatformInvoice invoice = invoiceService.get(invoiceId);
		if (invoice.isLegacy() || invoice.getStatus() == PlatformInvoiceStatus.DRAFT || invoice.getInvoiceNumber() == null) {
			throw new InvalidRequestException("PDF is available once the invoice is issued");
		}
		SupplierSnapshot supplier = invoiceService.supplierOf(invoice);
		RecipientSnapshot recipient = invoiceService.recipientOf(invoice);
		PlatformInvoice original = invoice.getOriginalInvoiceId() == null ? null : invoiceService.get(invoice.getOriginalInvoiceId());
		View view = view(invoice, supplier, recipient, original);
		byte[] pdf = pdfRenderer.render(htmlRenderer.render("platform-tax-invoice", Map.of("v", view)));
		return new PdfDocument(pdf, invoice.getInvoiceNumber().replace('/', '-'));
	}

	private static View view(PlatformInvoice i, SupplierSnapshot s, RecipientSnapshot r, PlatformInvoice original) {
		boolean credit = i.getDocumentType() == PlatformDocumentType.CREDIT_NOTE;
		boolean intra = i.getSupplyType() == SupplyType.INTRA;
		String cur = i.getCurrency();
		List<Row> rows = i.getLines().stream().map(l -> new Row(l.getLineNo(), l.getDescription(), l.getSac(), plain(l.getQuantity()),
				num(l.getUnitPrice(), cur), num(l.getDiscount(), cur), num(l.getTaxableValue(), cur), l.getGstRate().stripTrailingZeros().toPlainString() + "%",
				l.getGstRate().divide(java.math.BigDecimal.valueOf(2)).stripTrailingZeros().toPlainString() + "%", num(l.getCgst(), cur), num(l.getSgst(), cur), num(l.getIgst(), cur), num(l.getLineTotal(), cur))).toList();
		String placeOfSupply = i.getPlaceOfSupply() == null ? null
				: IndianState.fromCode(i.getPlaceOfSupply()).map(st -> st.displayName() + " (" + st.code() + ")").orElse(i.getPlaceOfSupply());
		return new View(credit ? "Credit Note" : "Tax Invoice", credit, intra, i.getInvoiceNumber(), date(i.getInvoiceDate()),
				credit ? null : date(i.getDueDate()), placeOfSupply, i.getPoNumber(),
				new Party(display(s.legalName(), s.tradeName()), address(s.addressLine1(), s.addressLine2(), s.city(), s.stateName(), s.pincode()),
						s.gstin(), s.pan(), null),
				new Party(r.legalName(), address(r.addressLine1(), r.addressLine2(), r.city(), r.stateName(), r.pincode()),
						blank(r.gstin()) ? "Unregistered" : r.gstin(), null, r.contactName()),
				original == null ? null : original.getInvoiceNumber(), original == null ? null : date(original.getInvoiceDate()),
				credit ? i.getNotes() : null, rows, num(i.getTaxableTotal(), cur), num(i.getCgstTotal(), cur), num(i.getSgstTotal(), cur),
				num(i.getIgstTotal(), cur), signed(i.getRoundOff(), cur), num(i.getAmount(), cur), MoneyText.inWords(i.getAmount(), cur),
				credit ? null : i.getNotes(), s.bankName(), s.bankAccountNumber(), s.bankIfsc(), s.bankBranch(), s.invoiceFooter(),
				s.tradeName() != null && !s.tradeName().isBlank() ? s.tradeName() : s.legalName(), s.logoDataUri());
	}

	/** Indian-grouped number without the currency symbol (the column headers carry the currency). */
	private static String num(BigDecimal v, String currency) {
		String formatted = MoneyText.format(v, currency);
		return formatted.substring(formatted.indexOf(' ') + 1);
	}

	private static String signed(BigDecimal v, String currency) {
		BigDecimal value = v == null ? BigDecimal.ZERO : v;
		return (value.signum() > 0 ? "+" : "") + num(value, currency);
	}

	private static String plain(BigDecimal v) {
		return v.stripTrailingZeros().toPlainString();
	}

	private static String date(LocalDate d) {
		return d == null ? null : DATE.format(d);
	}

	private static String display(String legal, String trade) {
		return blank(legal) ? trade : legal;
	}

	private static String address(String... parts) {
		StringBuilder sb = new StringBuilder();
		for (String p : parts) {
			if (!blank(p)) {
				sb.append(sb.length() > 0 ? ", " : "").append(p.trim());
			}
		}
		return sb.toString();
	}

	private static boolean blank(String s) {
		return s == null || s.isBlank();
	}
}
