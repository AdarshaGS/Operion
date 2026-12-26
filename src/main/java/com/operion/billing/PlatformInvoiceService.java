package com.operion.billing;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

import com.operion.audit.AuditLogService;
import com.operion.billing.api.InvoiceLineRequest;
import com.operion.billing.api.SaveDraftRequest;
import com.operion.common.InvalidRequestException;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.PlatformTransactional;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/**
 * Lifecycle of the platform's GST invoices: DRAFT (fully editable) -> ISSUED (numbered, snapshotted, frozen) -> PAID, and
 * the one way to change an issued invoice: {@link #correct} (credit note + cancelled original + fresh draft).
 * Numbers are assigned only inside issue()/correct(), in the caller's transaction, so a rollback leaves no gap.
 */
@Service
public class PlatformInvoiceService {

	static final String DRAFT_CREATE = "DRAFT_CREATE";
	static final String DRAFT_UPDATE = "DRAFT_UPDATE";
	static final String DRAFT_DELETE = "DRAFT_DELETE";
	static final String ISSUE = "ISSUE";
	static final String CORRECT = "CORRECT";
	static final String CN_ISSUE = "CN_ISSUE";
	static final ZoneId IST = ZoneId.of("Asia/Kolkata");

	private static final Pattern SAC = Pattern.compile("^[0-9]{4,8}$");
	private static final BigDecimal MAX_QUANTITY = new BigDecimal("1000000");
	private static final BigDecimal MAX_GST_RATE = new BigDecimal("28");

	/** Supplier details frozen on the invoice at issue. */
	public record SupplierSnapshot(String legalName, String tradeName, String addressLine1, String addressLine2, String city,
			String stateCode, String stateName, String pincode, String gstin, String pan, String bankName, String bankAccountNumber,
			String bankIfsc, String bankBranch, String logoDataUri, String invoiceFooter) {
	}

	/** Recipient (the school) details frozen on the invoice at issue. */
	public record RecipientSnapshot(String legalName, String addressLine1, String addressLine2, String city, String stateCode,
			String stateName, String pincode, String gstin, String contactName, String contactEmail, String contactPhone, String poNumber) {
	}

	public record CorrectionResult(PlatformInvoice creditNote, PlatformInvoice cancelledOriginal, PlatformInvoice newDraft) {
	}

	private final PlatformInvoiceRepository invoiceRepository;
	private final OrganisationRepository organisationRepository;
	private final SubscriptionRepository subscriptionRepository;
	private final BillingProfileService profileService;
	private final PlatformDocumentNumberService numberService;
	private final AuditLogService auditLogService;
	private final ObjectMapper objectMapper;
	private final Clock clock;

	public PlatformInvoiceService(PlatformInvoiceRepository invoiceRepository, OrganisationRepository organisationRepository,
			SubscriptionRepository subscriptionRepository, BillingProfileService profileService, PlatformDocumentNumberService numberService,
			AuditLogService auditLogService, ObjectMapper objectMapper, Clock clock) {
		this.invoiceRepository = invoiceRepository;
		this.organisationRepository = organisationRepository;
		this.subscriptionRepository = subscriptionRepository;
		this.profileService = profileService;
		this.numberService = numberService;
		this.auditLogService = auditLogService;
		this.objectMapper = objectMapper;
		this.clock = clock;
	}

	// ---- draft ------------------------------------------------------------------------------------------------------

	/**
	 * Creates a DRAFT with one pre-filled line (the plan + period, quantity 1, unit price = the entered pre-tax amount).
	 * studentCountAtBilling is supplied by the caller because counting students needs a tenant-scoped session of its own.
	 */
	@PlatformTransactional
	public PlatformInvoice createDraft(Long organisationId, LocalDate periodStart, LocalDate periodEnd, LocalDate dueDate, BigDecimal amount,
			int studentCountAtBilling) {
		Organisation organisation = organisationRepository.findById(organisationId)
				.orElseThrow(() -> new IllegalArgumentException("No organisation with id " + organisationId));
		Subscription subscription = subscriptionRepository.findByOrganisationIdAndStatus(organisationId, SubscriptionStatus.ACTIVE)
				.orElseThrow(() -> new IllegalStateException("Organisation " + organisationId + " has no active subscription"));
		PlatformCompanyProfile company = profileService.getCompanyProfile();

		LocalDate effectiveDue = dueDate != null ? dueDate : today().plusDays(company.getPaymentTermsDays());
		PlatformInvoice invoice = PlatformInvoice.newDraft(organisation, subscription, periodStart, periodEnd, studentCountAtBilling, effectiveDue);
		String description = truncate(subscription.getPlan().getName() + " subscription, " + periodStart + " to " + periodEnd, 300);
		PlatformInvoiceLine line = new PlatformInvoiceLine(invoice, 1, description, company.getDefaultSac(), BigDecimal.ONE, amount, null,
				company.getDefaultGstRate());
		Optional<OrganisationBillingProfile> orgProfile = findOrganisationProfile(organisationId);
		applyPlaceOfSupply(invoice, orgProfile);
		invoice.replaceLines(List.of(line), preview(List.of(line), company, orgProfile));
		PlatformInvoice saved = invoiceRepository.save(invoice);
		audit(organisationId, saved.getId(), DRAFT_CREATE, null, saved.getAmount());
		return saved;
	}

	@PlatformTransactional
	public PlatformInvoice saveDraft(Long id, SaveDraftRequest request) {
		PlatformInvoice invoice = require(id);
		if (request.version() != null && !request.version().equals(invoice.getVersion())) {
			throw new StaleUpdateException("The invoice was changed by someone else - reload and try again");
		}
		if (!invoice.isDraft()) {
			throw new InvalidRequestException("Only a draft invoice can be edited; this one is " + invoice.getStatus());
		}
		if (request.periodStart() == null || request.periodEnd() == null) {
			throw new InvalidRequestException("Billing period is required");
		}
		if (request.periodEnd().isBefore(request.periodStart())) {
			throw new InvalidRequestException("Period end cannot be before period start");
		}
		if (request.lines() == null) {
			throw new InvalidRequestException("Lines are required");
		}
		PlatformCompanyProfile company = profileService.getCompanyProfile();
		Long organisationId = invoice.getOrganisation().getId();
		Optional<OrganisationBillingProfile> orgProfile = findOrganisationProfile(organisationId);

		BigDecimal before = invoice.getAmount();
		invoice.updateDraft(request.periodStart(), request.periodEnd(), request.dueDate() != null ? request.dueDate() : invoice.getDueDate(),
				blankToNull(request.poNumber()), blankToNull(request.notes()));
		List<PlatformInvoiceLine> lines = buildLines(invoice, request.lines(), company);
		applyPlaceOfSupply(invoice, orgProfile);
		invoice.replaceLines(lines, preview(lines, company, orgProfile));
		PlatformInvoice saved = invoiceRepository.saveAndFlush(invoice);
		audit(organisationId, saved.getId(), DRAFT_UPDATE, before, saved.getAmount());
		return saved;
	}

	@PlatformTransactional
	public void deleteDraft(Long id) {
		PlatformInvoice invoice = require(id);
		if (!invoice.isDraft()) {
			throw new InvalidRequestException("Only a draft invoice can be deleted; this one is " + invoice.getStatus());
		}
		Long organisationId = invoice.getOrganisation().getId();
		BigDecimal amount = invoice.getAmount();
		invoiceRepository.delete(invoice);
		invoiceRepository.flush();
		audit(organisationId, id, DRAFT_DELETE, amount, null);
	}

	// ---- issue ------------------------------------------------------------------------------------------------------

	@PlatformTransactional
	public PlatformInvoice issue(Long id) {
		PlatformInvoice invoice = invoiceRepository.findForUpdate(id)
				.orElseThrow(() -> new IllegalArgumentException("No platform invoice with id " + id));
		if (!invoice.isDraft()) {
			throw new InvalidRequestException("Only a draft invoice can be issued; this one is " + invoice.getStatus());
		}
		PlatformCompanyProfile company = profileService.getCompanyProfile();
		if (isBlank(company.getGstin()) || isBlank(company.getStateCode())) {
			throw new InvalidRequestException("Set the company GSTIN and state in the company profile before issuing an invoice");
		}
		Long organisationId = invoice.getOrganisation().getId();
		OrganisationBillingProfile orgProfile = findOrganisationProfile(organisationId).orElse(null);
		if (orgProfile == null || isBlank(orgProfile.getStateCode())) {
			throw new InvalidRequestException("Set the school's billing profile (including its state) before issuing an invoice");
		}
		if (invoice.getLines().isEmpty()) {
			throw new InvalidRequestException("An invoice needs at least one line");
		}
		for (PlatformInvoiceLine line : invoice.getLines()) {
			if (isBlank(line.getSac())) {
				throw new InvalidRequestException("Line " + line.getLineNo() + " needs a SAC code before the invoice can be issued");
			}
		}

		invoice.setPlaceOfSupply(orgProfile.getStateCode());
		invoice.applyComputed(GstCalculator.calculate(GstCalculator.supplyType(company.getStateCode(), orgProfile.getStateCode()),
				inputs(invoice.getLines())));

		LocalDate invoiceDate = today();
		String fy = FinancialYear.of(invoiceDate);
		PlatformDocumentNumberService.Issued number = numberService.next(PlatformDocumentType.INVOICE, fy, company.getInvoiceNumberFormat());
		invoice.issue(number.number(), fy, (int) number.sequence(), invoiceDate, clock.instant(), toJson(supplier(company)),
				toJson(recipient(orgProfile)));
		PlatformInvoice saved = invoiceRepository.saveAndFlush(invoice);
		audit(organisationId, saved.getId(), ISSUE, null, saved.getInvoiceNumber() + " " + saved.getAmount());
		return saved;
	}

	// ---- correct ----------------------------------------------------------------------------------------------------

	/** Full credit note for the invoice (own number series), the original becomes CANCELLED, and a new pre-filled DRAFT replaces it. */
	@PlatformTransactional
	public CorrectionResult correct(Long id, String reason) {
		String cleanReason = reason == null ? "" : reason.trim();
		if (cleanReason.length() < 3 || cleanReason.length() > 500) {
			throw new InvalidRequestException("A reason of 3 to 500 characters is required");
		}
		PlatformInvoice original = invoiceRepository.findForUpdate(id)
				.orElseThrow(() -> new IllegalArgumentException("No platform invoice with id " + id));
		if (original.isLegacy()) {
			throw new InvalidRequestException("This invoice predates GST invoicing and cannot be corrected");
		}
		if (original.getDocumentType() != PlatformDocumentType.INVOICE) {
			throw new InvalidRequestException("A credit note cannot be corrected");
		}
		if (original.getStatus() == PlatformInvoiceStatus.PAID) {
			throw new InvalidRequestException(
					"This invoice is paid; correcting a paid invoice needs a refund, which arrives with the payments ledger.");
		}
		if (original.getStatus() != PlatformInvoiceStatus.ISSUED) {
			throw new InvalidRequestException("Only an issued invoice can be corrected; this one is " + original.getStatus());
		}
		PlatformCompanyProfile company = profileService.getCompanyProfile();
		Long organisationId = original.getOrganisation().getId();
		Instant now = clock.instant();
		LocalDate today = today();
		String fy = FinancialYear.of(today);

		// credit note: exact mirror of the original, with the original's frozen snapshots
		PlatformInvoice creditNote = PlatformInvoice.newCreditNote(original, cleanReason);
		List<PlatformInvoiceLine> noteLines = copyLines(creditNote, original.getLines());
		creditNote.replaceLines(noteLines, GstCalculator.calculate(original.getSupplyType(), inputs(noteLines)));
		PlatformDocumentNumberService.Issued number = numberService.next(PlatformDocumentType.CREDIT_NOTE, fy, company.getCreditNoteNumberFormat());
		creditNote.issue(number.number(), fy, (int) number.sequence(), today, now, original.getSupplierSnapshot(), original.getRecipientSnapshot());
		creditNote = invoiceRepository.save(creditNote);

		original.cancel(cleanReason, now);

		// replacement draft, pre-filled from the original but against the current profiles
		PlatformInvoice draft = PlatformInvoice.newDraft(original.getOrganisation(), original.getSubscription(), original.getPeriodStart(),
				original.getPeriodEnd(), original.getStudentCountAtBilling(), today.plusDays(company.getPaymentTermsDays()));
		draft.updateDraft(original.getPeriodStart(), original.getPeriodEnd(), draft.getDueDate(), original.getPoNumber(), original.getNotes());
		draft.setCorrectedFromId(original.getId());
		Optional<OrganisationBillingProfile> orgProfile = findOrganisationProfile(organisationId);
		List<PlatformInvoiceLine> draftLines = copyLines(draft, original.getLines());
		applyPlaceOfSupply(draft, orgProfile);
		draft.replaceLines(draftLines, preview(draftLines, company, orgProfile));
		draft = invoiceRepository.save(draft);
		original = invoiceRepository.saveAndFlush(original);

		audit(organisationId, original.getId(), CORRECT, original.getInvoiceNumber(), "credit note " + creditNote.getInvoiceNumber());
		audit(organisationId, creditNote.getId(), CN_ISSUE, null, creditNote.getInvoiceNumber() + " " + creditNote.getAmount());
		return new CorrectionResult(creditNote, original, draft);
	}

	// ---- paid / reads -----------------------------------------------------------------------------------------------

	@PlatformTransactional
	public PlatformInvoice markPaid(Long id) {
		PlatformInvoice invoice = require(id);
		PlatformInvoiceStatus previous = invoice.getStatus();
		invoice.markPaid(clock.instant());
		invoice = invoiceRepository.save(invoice);
		audit(invoice.getOrganisation().getId(), invoice.getId(), "STATUS_CHANGE", previous, PlatformInvoiceStatus.PAID);
		return invoice;
	}

	@PlatformTransactional(readOnly = true)
	public List<PlatformInvoice> list(PlatformDocumentType type, PlatformInvoiceStatus status) {
		return invoiceRepository.search(type, status);
	}

	@PlatformTransactional(readOnly = true)
	public PlatformInvoice get(Long id) {
		PlatformInvoice invoice = require(id);
		invoice.getLines().size(); // initialise while the session is open, so callers can map the lines
		return invoice;
	}

	/** The frozen supplier details of an issued document; null for drafts and legacy rows. */
	public SupplierSnapshot supplierOf(PlatformInvoice invoice) {
		return invoice.getSupplierSnapshot() == null ? null : objectMapper.readValue(invoice.getSupplierSnapshot(), SupplierSnapshot.class);
	}

	/** The frozen recipient details of an issued document; null for drafts and legacy rows. */
	public RecipientSnapshot recipientOf(PlatformInvoice invoice) {
		return invoice.getRecipientSnapshot() == null ? null : objectMapper.readValue(invoice.getRecipientSnapshot(), RecipientSnapshot.class);
	}

	// ---- helpers ----------------------------------------------------------------------------------------------------

	private PlatformInvoice require(Long id) {
		return invoiceRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No platform invoice with id " + id));
	}

	private Optional<OrganisationBillingProfile> findOrganisationProfile(Long organisationId) {
		return profileService.findOrganisationProfile(organisationId);
	}

	private LocalDate today() {
		return LocalDate.now(clock.withZone(IST));
	}

	private static void applyPlaceOfSupply(PlatformInvoice invoice, Optional<OrganisationBillingProfile> orgProfile) {
		String state = orgProfile.map(OrganisationBillingProfile::getStateCode).filter(s -> !isBlank(s)).orElse(null);
		invoice.setPlaceOfSupply(state);
	}

	/**
	 * Preview totals for a draft. Without both the supplier state and the recipient state the tax cannot be split, so the
	 * preview carries the taxable value only (no tax, no supply type) - the draft still saves and the real totals are set at issue.
	 */
	private static GstCalculator.Result preview(List<PlatformInvoiceLine> lines, PlatformCompanyProfile company,
			Optional<OrganisationBillingProfile> orgProfile) {
		String supplierState = company.getStateCode();
		String placeOfSupply = orgProfile.map(OrganisationBillingProfile::getStateCode).orElse(null);
		if (!isBlank(supplierState) && !isBlank(placeOfSupply)) {
			return GstCalculator.calculate(GstCalculator.supplyType(supplierState, placeOfSupply), inputs(lines));
		}
		List<GstCalculator.LineInput> untaxed = lines.stream()
				.map(l -> new GstCalculator.LineInput(l.getQuantity(), l.getUnitPrice(), l.getDiscount(), BigDecimal.ZERO)).toList();
		GstCalculator.Result base = GstCalculator.calculate(SupplyType.INTER, untaxed);
		return new GstCalculator.Result(null, base.lines(), base.taxableTotal(), base.cgstTotal(), base.sgstTotal(), base.igstTotal(),
				base.taxableTotal(), BigDecimal.ZERO.setScale(2), base.taxableTotal());
	}

	private static List<GstCalculator.LineInput> inputs(List<PlatformInvoiceLine> lines) {
		return lines.stream().map(l -> new GstCalculator.LineInput(l.getQuantity(), l.getUnitPrice(), l.getDiscount(), l.getGstRate())).toList();
	}

	private static List<PlatformInvoiceLine> copyLines(PlatformInvoice target, List<PlatformInvoiceLine> source) {
		List<PlatformInvoiceLine> copy = new ArrayList<>();
		for (PlatformInvoiceLine l : source) {
			copy.add(new PlatformInvoiceLine(target, l.getLineNo(), l.getDescription(), l.getSac(), l.getQuantity(), l.getUnitPrice(),
					l.getDiscount(), l.getGstRate()));
		}
		return copy;
	}

	private static List<PlatformInvoiceLine> buildLines(PlatformInvoice invoice, List<InvoiceLineRequest> requests, PlatformCompanyProfile company) {
		List<PlatformInvoiceLine> lines = new ArrayList<>();
		int lineNo = 1;
		for (InvoiceLineRequest r : requests) {
			String description = r.description() == null ? "" : r.description().trim();
			if (description.isEmpty() || description.length() > 300) {
				throw new InvalidRequestException("Line " + lineNo + ": description is required (up to 300 characters)");
			}
			if (r.quantity() == null || r.quantity().signum() <= 0 || r.quantity().compareTo(MAX_QUANTITY) > 0) {
				throw new InvalidRequestException("Line " + lineNo + ": quantity must be greater than 0 and at most 1,000,000");
			}
			if (r.unitPrice() == null || r.unitPrice().signum() < 0) {
				throw new InvalidRequestException("Line " + lineNo + ": unit price cannot be negative");
			}
			if (r.discount() != null && r.discount().signum() < 0) {
				throw new InvalidRequestException("Line " + lineNo + ": discount cannot be negative");
			}
			if (r.gstRate() == null || r.gstRate().signum() < 0 || r.gstRate().compareTo(MAX_GST_RATE) > 0) {
				throw new InvalidRequestException("Line " + lineNo + ": GST rate must be between 0 and 28");
			}
			String sac = blankToNull(r.sac());
			if (sac != null && !SAC.matcher(sac).matches()) {
				throw new InvalidRequestException("Line " + lineNo + ": SAC must be 4 to 8 digits");
			}
			if (sac == null) {
				sac = company.getDefaultSac();
			}
			lines.add(new PlatformInvoiceLine(invoice, lineNo++, description, sac, r.quantity(), r.unitPrice(), r.discount(), r.gstRate()));
		}
		return lines;
	}

	private static SupplierSnapshot supplier(PlatformCompanyProfile c) {
		return new SupplierSnapshot(c.getLegalName(), c.getTradeName(), c.getAddressLine1(), c.getAddressLine2(), c.getCity(), c.getStateCode(),
				stateName(c.getStateCode()), c.getPincode(), c.getGstin(), c.getPan(), c.getBankName(), c.getBankAccountNumber(), c.getBankIfsc(),
				c.getBankBranch(), c.getLogoDataUri(), c.getInvoiceFooter());
	}

	private static RecipientSnapshot recipient(OrganisationBillingProfile p) {
		return new RecipientSnapshot(p.getLegalName(), p.getAddressLine1(), p.getAddressLine2(), p.getCity(), p.getStateCode(),
				stateName(p.getStateCode()), p.getPincode(), p.getGstin(), p.getContactName(), p.getContactEmail(), p.getContactPhone(),
				p.getPoNumber());
	}

	private static String stateName(String code) {
		return IndianState.fromCode(code).map(IndianState::displayName).orElse(null);
	}

	private String toJson(Object snapshot) {
		return objectMapper.writeValueAsString(snapshot);
	}

	/** Same TenantContext-borrow as BillingService.subscribe(): a platform request carries no organisation of its own. */
	private void audit(Long organisationId, Long invoiceId, String action, Object before, Object after) {
		Long previousOrganisationId = TenantContext.getOrganisationId();
		Long previousActorId = TenantContext.getActorId();
		try {
			TenantContext.set(organisationId, previousActorId);
			auditLogService.record("PlatformInvoice", invoiceId, action, before, after);
		} finally {
			TenantContext.set(previousOrganisationId, previousActorId);
		}
	}

	private static boolean isBlank(String s) {
		return s == null || s.isBlank();
	}

	private static String blankToNull(String s) {
		return s == null || s.isBlank() ? null : s.trim();
	}

	private static String truncate(String s, int max) {
		return s.length() <= max ? s : s.substring(0, max);
	}
}
