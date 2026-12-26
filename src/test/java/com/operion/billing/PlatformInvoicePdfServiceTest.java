package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.operion.audit.AuditLogRepository;
import com.operion.billing.BillingTestConfig.MutableClock;
import com.operion.billing.api.CompanyProfileRequest;
import com.operion.billing.api.InvoiceLineRequest;
import com.operion.billing.api.OrganisationBillingProfileRequest;
import com.operion.billing.api.SaveDraftRequest;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.document.pdf.DocumentHtmlRenderer;
import com.operion.document.pdf.OpenHtmlToPdfRenderer;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, BillingTestConfig.class, PlatformInvoicePdfService.class, DocumentHtmlRenderer.class,
		OpenHtmlToPdfRenderer.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PlatformInvoicePdfServiceTest {

	private static final String SUPPLIER_GSTIN = "29ABCDE1234F1ZW";
	private static final String RECIPIENT_GSTIN = "29AAAAA0000A1ZY";

	@Autowired
	private PlatformInvoicePdfService pdfService;
	@Autowired
	private PlatformInvoiceService invoiceService;
	@Autowired
	private BillingProfileService profileService;
	@Autowired
	private PlatformInvoiceRepository invoiceRepository;
	@Autowired
	private PlatformDocumentCounterRepository counterRepository;
	@Autowired
	private OrganisationBillingProfileRepository orgProfileRepository;
	@Autowired
	private PlatformCompanyProfileRepository companyRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private PlanRepository planRepository;
	@Autowired
	private SubscriptionRepository subscriptionRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private MutableClock clock;

	private Organisation organisation;

	@BeforeEach
	void setUp() {
		invoiceRepository.deleteAll();
		counterRepository.deleteAll();
		orgProfileRepository.deleteAll();
		companyRepository.deleteAll();
		auditLogRepository.deleteAll();
		clock.set(Instant.parse("2026-04-10T04:30:00Z"));
		String slug = "pdf-" + UUID.randomUUID().toString().substring(0, 8);
		organisation = organisationRepository.save(new Organisation(slug, slug + " Trust", slug));
		Plan plan = planRepository.save(new Plan("P-" + slug, "Standard", new BigDecimal("100.00")));
		subscriptionRepository.save(new Subscription(organisation, plan, LocalDate.of(2026, 4, 1)));
		profileService.updateCompanyProfile(new CompanyProfileRequest("Operion Pvt Ltd", "Operion", "1 MG Road", null, "Bengaluru", "29", "560001",
				SUPPLIER_GSTIN, "ABCDE1234F", "HDFC", "123456789012", "HDFC0001234", "MG Road", null, "OP/{FY}/{SEQ:4}", "OP/CN/{FY}/{SEQ:3}",
				"998314", new BigDecimal("18"), 15, "Thank you for your business", null));
		profileService.upsertOrganisationProfile(organisation.getId(), new OrganisationBillingProfileRequest("Green Valley <School> & Co", "5 Church St",
				null, "Bengaluru", "29", "560002", RECIPIENT_GSTIN, "Principal", "p@school.test", "9999999999", null, null));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private PlatformInvoice issued() {
		PlatformInvoice draft = invoiceService.createDraft(organisation.getId(), LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31),
				LocalDate.of(2026, 4, 25), new BigDecimal("9999.60"), 0);
		invoiceService.saveDraft(draft.getId(), new SaveDraftRequest(draft.getPeriodStart(), draft.getPeriodEnd(), draft.getDueDate(), null, null,
				List.of(new InvoiceLineRequest("Platform subscription", "998314", new BigDecimal("120"), new BigDecimal("83.33"), null,
						new BigDecimal("18"))), draft.getVersion()));
		return invoiceService.issue(draft.getId());
	}

	private static String text(byte[] pdf) throws Exception {
		assertThat(new String(pdf, 0, 4)).isEqualTo("%PDF");
		try (PDDocument document = Loader.loadPDF(pdf)) {
			return new PDFTextStripper().getText(document);
		}
	}

	@Test
	void taxInvoicePdfCarriesTheRule46Fields() throws Exception {
		PlatformInvoice invoice = issued();

		PlatformInvoicePdfService.PdfDocument doc = pdfService.render(invoice.getId());
		String text = text(doc.bytes());

		assertThat(doc.fileName()).isEqualTo("OP-26-27-0001");
		assertThat(text).contains("Tax Invoice", "OP/26-27/0001", SUPPLIER_GSTIN, RECIPIENT_GSTIN, "Karnataka (29)", "CGST", "SGST", "11,800.00",
				"Rupees Eleven Thousand Eight Hundred Only", "reverse charge", "Authorised signatory", "Green Valley <School> & Co");
		// Same-state supply at 18%: CGST and SGST columns each print 9%, never the full 18%.
		assertThat(text).contains("9%").doesNotContain("18%");
	}

	@Test
	void creditNotePdfNamesTheOriginalInvoice() throws Exception {
		PlatformInvoice invoice = issued();
		PlatformInvoiceService.CorrectionResult result = invoiceService.correct(invoice.getId(), "Wrong student count");

		String text = text(pdfService.render(result.creditNote().getId()).bytes());

		assertThat(text).contains("Credit Note", "OP/CN/26-27/001", "OP/26-27/0001", "Wrong student count");
	}

	@Test
	void draftPdfIsRejected() {
		PlatformInvoice draft = invoiceService.createDraft(organisation.getId(), LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31),
				LocalDate.of(2026, 4, 25), new BigDecimal("1000.00"), 0);

		assertThatThrownBy(() -> pdfService.render(draft.getId())).isInstanceOf(InvalidRequestException.class)
				.hasMessage("PDF is available once the invoice is issued");
	}
}
