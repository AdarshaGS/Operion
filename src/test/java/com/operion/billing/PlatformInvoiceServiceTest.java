package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.billing.BillingTestConfig.MutableClock;
import com.operion.billing.api.CompanyProfileRequest;
import com.operion.billing.api.InvoiceLineRequest;
import com.operion.billing.api.OrganisationBillingProfileRequest;
import com.operion.billing.api.SaveDraftRequest;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Platform GST invoice lifecycle: draft editing, issue (numbering, snapshots, GST totals), correct (credit note + replacement
 * draft) and the guards around them. The real services are wired in (BillingTestConfig) so transactions and row locks are real.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, BillingTestConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PlatformInvoiceServiceTest {

	private static final String SAC = "998314";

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
		clock.set(Instant.parse("2026-04-10T04:30:00Z")); // 10 Apr 2026, 10:00 IST -> FY 26-27
		organisation = newOrganisationWithSubscription();
		saveCompany(SAC, "29ABCDE1234F1ZW", "29");
		saveOrgProfile(organisation, "29");
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	// ---- fixtures ---------------------------------------------------------------------------------------------------

	private Organisation newOrganisationWithSubscription() {
		String slug = "inv-" + UUID.randomUUID().toString().substring(0, 8);
		Organisation org = organisationRepository.save(new Organisation(slug, slug + " Trust", slug));
		Plan plan = planRepository.save(new Plan("P-" + slug, "Standard", new BigDecimal("100.00")));
		subscriptionRepository.save(new Subscription(org, plan, LocalDate.of(2026, 4, 1)));
		return org;
	}

	private void saveCompany(String sac, String gstin, String state) {
		profileService.updateCompanyProfile(new CompanyProfileRequest("Operion Pvt Ltd", "Operion", "1 MG Road", null, "Bengaluru", state,
				"560001", gstin, gstin == null ? null : "ABCDE1234F", "HDFC", "123456789012", "HDFC0001234", "MG Road", null,
				"OP/{FY}/{SEQ:4}", "OP/CN/{FY}/{SEQ:3}", sac, new BigDecimal("18"), 15, "Thank you", null));
	}

	private void saveOrgProfile(Organisation org, String state) {
		OrganisationBillingProfile existing = orgProfileRepository.findByOrganisationId(org.getId()).orElse(null);
		profileService.upsertOrganisationProfile(org.getId(), new OrganisationBillingProfileRequest("School " + org.getId(), "5 Church St", null,
				"Bengaluru", state, "560002", null, "Principal", "p@school.test", "9999999999", null, existing == null ? null : existing.getVersion()));
	}

	private PlatformInvoice draft(Organisation org, String amount) {
		return invoiceService.createDraft(org.getId(), LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31), LocalDate.of(2026, 4, 25),
				new BigDecimal(amount), 0);
	}

	private PlatformInvoice draft() {
		return draft(organisation, "1000.00");
	}

	private static InvoiceLineRequest line(String description, String sac, String qty, String price, String discount, String rate) {
		return new InvoiceLineRequest(description, sac, new BigDecimal(qty), new BigDecimal(price),
				discount == null ? null : new BigDecimal(discount), new BigDecimal(rate));
	}

	private SaveDraftRequest save(PlatformInvoice invoice, InvoiceLineRequest... lines) {
		return new SaveDraftRequest(invoice.getPeriodStart(), invoice.getPeriodEnd(), invoice.getDueDate(), "PO-1", "a note", List.of(lines),
				invoice.getVersion());
	}

	private void setClock(String isoInstant) {
		clock.set(Instant.parse(isoInstant));
	}

	// ---- draft ------------------------------------------------------------------------------------------------------

	@Test
	void creatingADraftPrefillsOneLineFromThePlanAndCompanyDefaults() {
		PlatformInvoice draft = draft();

		assertThat(draft.getStatus()).isEqualTo(PlatformInvoiceStatus.DRAFT);
		assertThat(draft.getInvoiceNumber()).isNull();
		assertThat(draft.getLines()).hasSize(1);
		PlatformInvoiceLine line = draft.getLines().get(0);
		assertThat(line.getDescription()).contains("Standard").contains("2026-04-01");
		assertThat(line.getSac()).isEqualTo(SAC);
		assertThat(line.getQuantity()).isEqualByComparingTo("1");
		assertThat(line.getUnitPrice()).isEqualByComparingTo("1000.00");
		assertThat(line.getGstRate()).isEqualByComparingTo("18");
		// KA -> KA preview: 18% split as CGST + SGST, rounded to the rupee
		assertThat(draft.getTaxableTotal()).isEqualByComparingTo("1000.00");
		assertThat(draft.getAmount()).isEqualByComparingTo("1180.00");
		assertThat(draft.getPlaceOfSupply()).isEqualTo("29");
	}

	@Test
	void aDraftWithoutAnOrganisationProfileStillSavesWithATaxableOnlyPreview() {
		Organisation bare = newOrganisationWithSubscription();

		PlatformInvoice draft = draft(bare, "500.00");
		assertThat(draft.getPlaceOfSupply()).isNull();
		assertThat(draft.getSupplyType()).isNull();
		assertThat(draft.getAmount()).isEqualByComparingTo("500.00");

		PlatformInvoice saved = invoiceService.saveDraft(draft.getId(), save(draft, line("Custom", null, "2", "300", null, "18")));
		assertThat(saved.getAmount()).isEqualByComparingTo("600.00");
		assertThat(saved.getLines().get(0).getSac()).isEqualTo(SAC); // blank SAC falls back to the company default
	}

	@Test
	void editingAddingAndRemovingLinesReplacesThemAndRecomputes() {
		PlatformInvoice draft = draft();

		PlatformInvoice two = invoiceService.saveDraft(draft.getId(),
				save(draft, line("Licence", SAC, "1", "1000", null, "18"), line("Training", "999293", "2", "250", "100", "12")));
		assertThat(two.getLines()).extracting(PlatformInvoiceLine::getDescription).containsExactly("Licence", "Training");
		assertThat(two.getTaxableTotal()).isEqualByComparingTo("1400.00"); // 1000 + (500 - 100)
		assertThat(two.getPoNumber()).isEqualTo("PO-1");

		PlatformInvoice one = invoiceService.saveDraft(two.getId(), save(two, line("Licence only", SAC, "1", "1000", null, "18")));
		assertThat(one.getLines()).hasSize(1);
		assertThat(one.getAmount()).isEqualByComparingTo("1180.00");
		assertThat(invoiceService.get(one.getId()).getLines()).hasSize(1);
	}

	@Test
	void aDraftCanBeDeletedAndDeletingTwiceIsNotFound() {
		PlatformInvoice draft = draft();
		invoiceService.deleteDraft(draft.getId());

		assertThat(invoiceRepository.findById(draft.getId())).isEmpty();
		assertThatThrownBy(() -> invoiceService.deleteDraft(draft.getId())).isInstanceOf(IllegalArgumentException.class);
		List<String> actions = auditLogRepository.findAll().stream().map(AuditLog::getAction).toList();
		assertThat(actions).contains("DRAFT_CREATE", "DRAFT_DELETE");
	}

	@Test
	void savingWithAStaleVersionIsRejected() {
		PlatformInvoice draft = draft();
		PlatformInvoice first = invoiceService.saveDraft(draft.getId(), save(draft, line("A", SAC, "1", "10", null, "18")));
		assertThat(first.getVersion()).isGreaterThan(draft.getVersion());

		assertThatThrownBy(() -> invoiceService.saveDraft(draft.getId(), save(draft, line("B", SAC, "1", "20", null, "18"))))
				.isInstanceOf(StaleUpdateException.class);
	}

	@Test
	void invalidLinesAreRefused() {
		PlatformInvoice draft = draft();
		assertThatThrownBy(() -> invoiceService.saveDraft(draft.getId(), save(draft, line("X", "12", "1", "10", null, "18"))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.saveDraft(draft.getId(), save(draft, line("X", SAC, "1", "10", null, "29"))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.saveDraft(draft.getId(), save(draft, line("X", SAC, "0", "10", null, "18"))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.saveDraft(draft.getId(), save(draft, line(" ", SAC, "1", "10", null, "18"))))
				.isInstanceOf(InvalidRequestException.class);
	}

	// ---- issue ------------------------------------------------------------------------------------------------------

	@Test
	void issueIsBlockedWithoutACompanyGstin() {
		saveCompany(SAC, null, "29");
		PlatformInvoice draft = draft();
		assertThatThrownBy(() -> invoiceService.issue(draft.getId())).isInstanceOf(InvalidRequestException.class).hasMessageContaining("GSTIN");
		assertThat(invoiceService.get(draft.getId()).getStatus()).isEqualTo(PlatformInvoiceStatus.DRAFT);
	}

	@Test
	void issueIsBlockedWithoutAnOrganisationBillingProfile() {
		Organisation bare = newOrganisationWithSubscription();
		PlatformInvoice draft = draft(bare, "100.00");
		assertThatThrownBy(() -> invoiceService.issue(draft.getId())).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("billing profile");
	}

	@Test
	void issueIsBlockedWhenALineHasNoSac() {
		saveCompany(null, "29ABCDE1234F1ZW", "29");
		PlatformInvoice draft = draft();
		assertThatThrownBy(() -> invoiceService.issue(draft.getId())).isInstanceOf(InvalidRequestException.class).hasMessageContaining("SAC");

		PlatformInvoice fixed = invoiceService.saveDraft(draft.getId(), save(draft, line("Licence", SAC, "1", "1000", null, "18")));
		assertThat(invoiceService.issue(fixed.getId()).getStatus()).isEqualTo(PlatformInvoiceStatus.ISSUED);
	}

	@Test
	void issueNumbersAreConsecutiveWithinAFinancialYear() {
		setClock("2026-03-15T06:00:00Z");
		PlatformInvoice first = invoiceService.issue(draft().getId());
		PlatformInvoice second = invoiceService.issue(draft().getId());

		assertThat(first.getInvoiceNumber()).isEqualTo("OP/25-26/0001");
		assertThat(second.getInvoiceNumber()).isEqualTo("OP/25-26/0002");
		assertThat(first.getFinancialYear()).isEqualTo("25-26");
		assertThat(first.getSequenceNo()).isEqualTo(1);
		assertThat(first.getInvoiceDate()).isEqualTo(LocalDate.of(2026, 3, 15));
		assertThat(first.getSupplierSnapshot()).contains("29ABCDE1234F1ZW").contains("Karnataka");
		assertThat(first.getRecipientSnapshot()).contains("Principal");
	}

	@Test
	void theFinancialYearBoundaryIsReadInIndianTimeAndTheCounterRestarts() {
		setClock("2026-03-31T18:00:00Z"); // 31 Mar 2026, 23:30 IST
		PlatformInvoice lastOfYear = invoiceService.issue(draft().getId());
		setClock("2026-03-31T19:00:00Z"); // 1 Apr 2026, 00:30 IST (still 31 Mar in UTC)
		PlatformInvoice firstOfNext = invoiceService.issue(draft().getId());
		PlatformInvoice secondOfNext = invoiceService.issue(draft().getId());

		assertThat(lastOfYear.getInvoiceNumber()).isEqualTo("OP/25-26/0001");
		assertThat(lastOfYear.getInvoiceDate()).isEqualTo(LocalDate.of(2026, 3, 31));
		assertThat(firstOfNext.getInvoiceNumber()).isEqualTo("OP/26-27/0001");
		assertThat(firstOfNext.getInvoiceDate()).isEqualTo(LocalDate.of(2026, 4, 1));
		assertThat(secondOfNext.getInvoiceNumber()).isEqualTo("OP/26-27/0002");
	}

	@Test
	void anIssuedInvoiceRefusesFurtherEdits() {
		PlatformInvoice issued = invoiceService.issue(draft().getId());
		assertThatThrownBy(() -> invoiceService.saveDraft(issued.getId(), save(issued, line("X", SAC, "1", "10", null, "18"))))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.deleteDraft(issued.getId())).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.issue(issued.getId())).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void intraStateInvoicesSplitCgstAndSgstAndInterStateUseIgst() {
		// worked example: 120 x 83.33 = 9999.60 @ 18%, supplier Karnataka
		PlatformInvoice intraDraft = draft();
		invoiceService.saveDraft(intraDraft.getId(), save(intraDraft, line("Licences", SAC, "120", "83.33", null, "18")));
		PlatformInvoice intra = invoiceService.issue(intraDraft.getId());

		assertThat(intra.getSupplyType()).isEqualTo(SupplyType.INTRA);
		assertThat(intra.getPlaceOfSupply()).isEqualTo("29");
		assertThat(intra.getTaxableTotal()).isEqualByComparingTo("9999.60");
		assertThat(intra.getCgstTotal()).isEqualByComparingTo("899.96");
		assertThat(intra.getSgstTotal()).isEqualByComparingTo("899.96");
		assertThat(intra.getIgstTotal()).isEqualByComparingTo("0.00");
		assertThat(intra.getRoundOff()).isEqualByComparingTo("0.48");
		assertThat(intra.getAmount()).isEqualByComparingTo("11800.00");

		Organisation maharashtra = newOrganisationWithSubscription();
		saveOrgProfile(maharashtra, "27");
		PlatformInvoice interDraft = draft(maharashtra, "1.00");
		invoiceService.saveDraft(interDraft.getId(), save(interDraft, line("Licences", SAC, "120", "83.33", null, "18")));
		PlatformInvoice inter = invoiceService.issue(interDraft.getId());

		assertThat(inter.getSupplyType()).isEqualTo(SupplyType.INTER);
		assertThat(inter.getPlaceOfSupply()).isEqualTo("27");
		assertThat(inter.getCgstTotal()).isEqualByComparingTo("0.00");
		assertThat(inter.getIgstTotal()).isEqualByComparingTo("1799.93");
		assertThat(inter.getRoundOff()).isEqualByComparingTo("0.47");
		assertThat(inter.getAmount()).isEqualByComparingTo("11800.00");
	}

	@Test
	void twoThreadsIssuingDifferentDraftsGetDistinctConsecutiveNumbers() throws Exception {
		invoiceService.issue(draft().getId()); // seeds the counter row, so this exercises the row lock rather than first-creation
		Long a = draft().getId();
		Long b = draft().getId();

		CountDownLatch go = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			List<Future<PlatformInvoice>> results = List.of(pool.submit(() -> {
				go.await();
				return invoiceService.issue(a);
			}), pool.submit(() -> {
				go.await();
				return invoiceService.issue(b);
			}));
			go.countDown();
			Set<String> numbers = Set.of(results.get(0).get().getInvoiceNumber(), results.get(1).get().getInvoiceNumber());
			assertThat(numbers).containsExactlyInAnyOrder("OP/26-27/0002", "OP/26-27/0003");
		} finally {
			pool.shutdownNow();
		}
	}

	// ---- correct ----------------------------------------------------------------------------------------------------

	@Test
	void correctingAnIssuedInvoiceCreatesACreditNoteCancelsTheOriginalAndOpensANewDraft() {
		PlatformInvoice original = invoiceService.issue(draft().getId());
		assertThat(original.getInvoiceNumber()).isEqualTo("OP/26-27/0001");

		PlatformInvoiceService.CorrectionResult result = invoiceService.correct(original.getId(), "Wrong amount");

		PlatformInvoice note = result.creditNote();
		assertThat(note.getDocumentType()).isEqualTo(PlatformDocumentType.CREDIT_NOTE);
		assertThat(note.getStatus()).isEqualTo(PlatformInvoiceStatus.ISSUED);
		assertThat(note.getInvoiceNumber()).isEqualTo("OP/CN/26-27/001");
		assertThat(note.getOriginalInvoiceId()).isEqualTo(original.getId());
		assertThat(note.getAmount()).isEqualByComparingTo(original.getAmount());
		assertThat(note.getLines()).hasSize(1);
		assertThat(note.getSupplierSnapshot()).isEqualTo(original.getSupplierSnapshot());
		assertThat(note.getNotes()).isEqualTo("Wrong amount");

		PlatformInvoice cancelled = invoiceService.get(original.getId());
		assertThat(cancelled.getStatus()).isEqualTo(PlatformInvoiceStatus.CANCELLED);
		assertThat(cancelled.getCancelReason()).isEqualTo("Wrong amount");
		assertThat(cancelled.getCancelledAt()).isNotNull();
		assertThat(cancelled.getInvoiceNumber()).isEqualTo("OP/26-27/0001");

		PlatformInvoice replacement = result.newDraft();
		assertThat(replacement.getStatus()).isEqualTo(PlatformInvoiceStatus.DRAFT);
		assertThat(replacement.getCorrectedFromId()).isEqualTo(original.getId());
		assertThat(replacement.getInvoiceNumber()).isNull();
		assertThat(invoiceService.get(replacement.getId()).getLines()).hasSize(1);
		assertThat(replacement.getAmount()).isEqualByComparingTo(original.getAmount());

		List<String> actions = auditLogRepository.findAll().stream().map(AuditLog::getAction).collect(Collectors.toList());
		assertThat(actions).contains("ISSUE", "CORRECT", "CN_ISSUE");

		// the credit note cannot be paid, and the replacement can be issued with the next invoice number
		assertThatThrownBy(() -> invoiceService.markPaid(note.getId())).isInstanceOf(InvalidRequestException.class);
		assertThat(invoiceService.issue(replacement.getId()).getInvoiceNumber()).isEqualTo("OP/26-27/0002");
	}

	@Test
	void invoiceAndCreditNoteSeriesAreIndependent() {
		PlatformInvoice first = invoiceService.issue(draft().getId());
		PlatformInvoice second = invoiceService.issue(draft().getId());
		PlatformInvoice note1 = invoiceService.correct(first.getId(), "Reason one").creditNote();
		PlatformInvoice third = invoiceService.issue(draft().getId());
		PlatformInvoice note2 = invoiceService.correct(second.getId(), "Reason two").creditNote();

		assertThat(note1.getInvoiceNumber()).isEqualTo("OP/CN/26-27/001");
		assertThat(note2.getInvoiceNumber()).isEqualTo("OP/CN/26-27/002");
		assertThat(third.getInvoiceNumber()).isEqualTo("OP/26-27/0003");
	}

	@Test
	void correctingAPaidInvoiceIsRejectedWithTheRefundExplanation() {
		PlatformInvoice issued = invoiceService.issue(draft().getId());
		invoiceService.markPaid(issued.getId());

		assertThatThrownBy(() -> invoiceService.correct(issued.getId(), "Wrong amount")).isInstanceOf(InvalidRequestException.class)
				.hasMessage("This invoice is paid; correcting a paid invoice needs a refund, which arrives with the payments ledger.");
		assertThat(invoiceService.get(issued.getId()).getStatus()).isEqualTo(PlatformInvoiceStatus.PAID);
	}

	@Test
	void correctingALegacyInvoiceADraftOrAShortReasonIsRejected() {
		PlatformInvoice legacy = legacyIssued();
		assertThatThrownBy(() -> invoiceService.correct(legacy.getId(), "Wrong amount")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("predates");

		PlatformInvoice draft = draft();
		assertThatThrownBy(() -> invoiceService.correct(draft.getId(), "Wrong amount")).isInstanceOf(InvalidRequestException.class);

		PlatformInvoice issued = invoiceService.issue(draft().getId());
		assertThatThrownBy(() -> invoiceService.correct(issued.getId(), "ab")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.correct(issued.getId(), "  ")).isInstanceOf(InvalidRequestException.class);
	}

	// ---- mark paid --------------------------------------------------------------------------------------------------

	@Test
	void aLegacyIssuedRowCanStillBeMarkedPaid() {
		PlatformInvoice legacy = legacyIssued();
		PlatformInvoice paid = invoiceService.markPaid(legacy.getId());
		assertThat(paid.getStatus()).isEqualTo(PlatformInvoiceStatus.PAID);
		assertThat(paid.getPaidAt()).isNotNull();
	}

	@Test
	void markPaidRejectsDraftsCancelledInvoicesAndCreditNotes() {
		PlatformInvoice draft = draft();
		assertThatThrownBy(() -> invoiceService.markPaid(draft.getId())).isInstanceOf(InvalidRequestException.class);

		PlatformInvoice issued = invoiceService.issue(draft().getId());
		PlatformInvoiceService.CorrectionResult result = invoiceService.correct(issued.getId(), "Wrong amount");
		assertThatThrownBy(() -> invoiceService.markPaid(issued.getId())).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> invoiceService.markPaid(result.creditNote().getId())).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void listFiltersByTypeAndStatus() {
		PlatformInvoice issued = invoiceService.issue(draft().getId());
		draft();
		PlatformInvoiceService.CorrectionResult result = invoiceService.correct(issued.getId(), "Wrong amount");

		assertThat(invoiceService.list(null, null)).hasSize(4); // issued (now cancelled), draft, credit note, replacement draft
		assertThat(invoiceService.list(PlatformDocumentType.CREDIT_NOTE, null)).extracting(PlatformInvoice::getId)
				.containsExactly(result.creditNote().getId());
		assertThat(invoiceService.list(PlatformDocumentType.INVOICE, PlatformInvoiceStatus.CANCELLED)).hasSize(1);
		assertThat(invoiceService.list(null, PlatformInvoiceStatus.DRAFT)).hasSize(2);
	}

	/** An ISSUED, un-numbered row as created before GST invoicing existed. */
	private PlatformInvoice legacyIssued() {
		Subscription subscription = subscriptionRepository.findByOrganisationIdAndStatus(organisation.getId(), SubscriptionStatus.ACTIVE)
				.orElseThrow();
		PlatformInvoice legacy = new PlatformInvoice(organisation, subscription, LocalDate.of(2025, 4, 1), LocalDate.of(2026, 3, 31), 0,
				new BigDecimal("100.00"), LocalDate.of(2025, 4, 15));
		ReflectionTestUtils.setField(legacy, "legacy", true);
		return invoiceRepository.save(legacy);
	}
}
