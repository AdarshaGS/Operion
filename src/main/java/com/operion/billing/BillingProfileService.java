package com.operion.billing;

import java.math.BigDecimal;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.operion.audit.AuditLogService;
import com.operion.billing.api.CompanyProfileRequest;
import com.operion.billing.api.OrganisationBillingProfileRequest;
import com.operion.common.InvalidRequestException;
import com.operion.common.StaleUpdateException;
import com.operion.common.TenantContext;
import com.operion.common.persistence.PlatformTransactional;
import com.operion.organisation.DocumentNumberFormatter;
import com.operion.organisation.OrganisationRepository;
import org.springframework.stereotype.Service;

/**
 * The platform's own company profile (supplier on every tax invoice) and each school's billing profile (recipient).
 * Both are editable at any time - every update is audited as a field diff and only affects invoices issued afterwards.
 * Saving is lenient (fields may be blank); what an invoice needs is enforced when it is issued.
 */
@Service
public class BillingProfileService {

	static final String PROFILE_UPDATE = "PROFILE_UPDATE";
	static final int MAX_LOGO_CHARS = 200 * 1024;
	static final int MAX_NUMBER_LENGTH = 16;
	/** A financial year renders as "25-26". */
	private static final int FY_LENGTH = 5;

	private static final Pattern PINCODE = Pattern.compile("^[0-9]{6}$");
	private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
	private static final Pattern PAN = Pattern.compile("^[A-Z]{5}[0-9]{4}[A-Z]$");
	private static final Pattern IFSC = Pattern.compile("^[A-Z]{4}0[A-Z0-9]{6}$");
	private static final Pattern SAC = Pattern.compile("^[0-9]{4,8}$");
	private static final Pattern LOGO = Pattern.compile("^data:image/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$");
	private static final Pattern NUMBER_TOKENS = Pattern.compile("\\{FY}|\\{SEQ(?::(\\d+))?}");
	private static final Pattern NUMBER_LITERALS = Pattern.compile("^[A-Z0-9/-]*$");

	private final PlatformCompanyProfileRepository companyProfileRepository;
	private final OrganisationBillingProfileRepository organisationProfileRepository;
	private final OrganisationRepository organisationRepository;
	private final AuditLogService auditLogService;

	public BillingProfileService(PlatformCompanyProfileRepository companyProfileRepository,
			OrganisationBillingProfileRepository organisationProfileRepository, OrganisationRepository organisationRepository,
			AuditLogService auditLogService) {
		this.companyProfileRepository = companyProfileRepository;
		this.organisationProfileRepository = organisationProfileRepository;
		this.organisationRepository = organisationRepository;
		this.auditLogService = auditLogService;
	}

	@PlatformTransactional
	public PlatformCompanyProfile getCompanyProfile() {
		return companyProfileRepository.findFirstByOrderByIdAsc().orElseGet(() -> companyProfileRepository.save(new PlatformCompanyProfile()));
	}

	@PlatformTransactional
	public PlatformCompanyProfile updateCompanyProfile(CompanyProfileRequest request) {
		PlatformCompanyProfile profile = getCompanyProfile();
		requireCurrent(request.version(), profile.getVersion(), "company profile");
		CompanyProfileRequest clean = validate(request);

		Map<String, Object> before = snapshot(profile);
		profile.apply(clean);
		PlatformCompanyProfile saved = companyProfileRepository.saveAndFlush(profile);
		recordDiff("PlatformCompanyProfile", saved.getId(), null, before, snapshot(saved));
		return saved;
	}

	@PlatformTransactional
	public Optional<OrganisationBillingProfile> findOrganisationProfile(Long organisationId) {
		return organisationProfileRepository.findByOrganisationId(organisationId);
	}

	@PlatformTransactional
	public OrganisationBillingProfile upsertOrganisationProfile(Long organisationId, OrganisationBillingProfileRequest request) {
		var organisation = organisationRepository.findById(organisationId)
				.orElseThrow(() -> new IllegalArgumentException("No organisation with id " + organisationId));
		OrganisationBillingProfile profile = organisationProfileRepository.findByOrganisationId(organisationId)
				.orElseGet(() -> new OrganisationBillingProfile(organisation));
		if (profile.getId() != null) {
			requireCurrent(request.version(), profile.getVersion(), "billing profile");
		}
		OrganisationBillingProfileRequest clean = validate(request);

		Map<String, Object> before = snapshot(profile);
		profile.apply(clean);
		OrganisationBillingProfile saved = organisationProfileRepository.saveAndFlush(profile);
		recordDiff("OrganisationBillingProfile", saved.getId(), organisationId, before, snapshot(saved));
		return saved;
	}

	// ---- validation -------------------------------------------------------------------------------------------------

	CompanyProfileRequest validate(CompanyProfileRequest r) {
		String state = state(r.stateCode());
		String pan = blankToNull(r.pan()) == null ? null : r.pan().trim().toUpperCase();
		if (pan != null && !PAN.matcher(pan).matches()) {
			throw new InvalidRequestException("PAN must be 10 characters like ABCDE1234F");
		}
		String gstin = GstinValidator.normalise(blankToNull(r.gstin()));
		if (gstin != null) {
			state = state != null ? state : gstinState(gstin);
			GstinValidator.validate(gstin, state, pan);
		}
		String ifsc = blankToNull(r.bankIfsc()) == null ? null : r.bankIfsc().trim().toUpperCase();
		if (ifsc != null && !IFSC.matcher(ifsc).matches()) {
			throw new InvalidRequestException("IFSC must be 11 characters like HDFC0001234");
		}
		BigDecimal rate = r.defaultGstRate() == null ? new BigDecimal("18.00") : r.defaultGstRate();
		if (rate.signum() < 0 || rate.compareTo(new BigDecimal("28")) > 0) {
			throw new InvalidRequestException("Default GST rate must be between 0 and 28");
		}
		int terms = r.paymentTermsDays() == null ? 15 : r.paymentTermsDays();
		if (terms < 0 || terms > 365) {
			throw new InvalidRequestException("Payment terms must be between 0 and 365 days");
		}
		String sac = blankToNull(r.defaultSac());
		if (sac != null && !SAC.matcher(sac).matches()) {
			throw new InvalidRequestException("SAC must be 4 to 8 digits");
		}
		return new CompanyProfileRequest(blankToNull(r.legalName()), blankToNull(r.tradeName()), blankToNull(r.addressLine1()),
				blankToNull(r.addressLine2()), blankToNull(r.city()), state, pincode(r.pincode()), gstin, pan,
				blankToNull(r.bankName()), blankToNull(r.bankAccountNumber()), ifsc, blankToNull(r.bankBranch()), logo(r.logoDataUri()),
				numberFormat(r.invoiceNumberFormat(), PlatformCompanyProfile.DEFAULT_INVOICE_FORMAT, "Invoice"),
				numberFormat(r.creditNoteNumberFormat(), PlatformCompanyProfile.DEFAULT_CREDIT_NOTE_FORMAT, "Credit note"),
				sac, rate.setScale(2, java.math.RoundingMode.HALF_UP), terms, blankToNull(r.invoiceFooter()), r.version());
	}

	OrganisationBillingProfileRequest validate(OrganisationBillingProfileRequest r) {
		String state = state(r.stateCode());
		String gstin = GstinValidator.normalise(blankToNull(r.gstin()));
		if (gstin != null) {
			state = state != null ? state : gstinState(gstin);
			GstinValidator.validate(gstin, state, null);
		}
		String email = blankToNull(r.contactEmail());
		if (email != null && !EMAIL.matcher(email).matches()) {
			throw new InvalidRequestException("Contact email is not a valid email address");
		}
		return new OrganisationBillingProfileRequest(blankToNull(r.legalName()), blankToNull(r.addressLine1()),
				blankToNull(r.addressLine2()), blankToNull(r.city()), state, pincode(r.pincode()), gstin, blankToNull(r.contactName()),
				email, blankToNull(r.contactPhone()), blankToNull(r.poNumber()), r.version());
	}

	/** Checks an invoice / credit-note numbering template; returns the trimmed template (or the default when blank). */
	static String numberFormat(String template, String defaultFormat, String label) {
		String value = blankToNull(template);
		if (value == null) {
			return defaultFormat;
		}
		value = value.trim();
		DocumentNumberFormatter.requireValid(value);
		Matcher tokens = NUMBER_TOKENS.matcher(value);
		int fyCount = 0;
		int seqCount = 0;
		int renderedLength = 0;
		int literalLength = 0;
		StringBuilder literals = new StringBuilder();
		int last = 0;
		while (tokens.find()) {
			literals.append(value, last, tokens.start());
			last = tokens.end();
			if (tokens.group().equals("{FY}")) {
				fyCount++;
				renderedLength += FY_LENGTH;
			} else {
				seqCount++;
				renderedLength += tokens.group(1) == null ? 1 : Integer.parseInt(tokens.group(1));
			}
		}
		literals.append(value.substring(last));
		literalLength = literals.length();
		if (fyCount != 1 || seqCount != 1) {
			throw new InvalidRequestException(label + " number format must contain {FY} and {SEQ:n} exactly once, e.g. OP/{FY}/{SEQ:4}");
		}
		if (!NUMBER_LITERALS.matcher(literals).matches()) {
			throw new InvalidRequestException(label + " number format may only use capital letters, digits, '/' and '-' besides {FY} and {SEQ:n}");
		}
		if (renderedLength + literalLength > MAX_NUMBER_LENGTH) {
			throw new InvalidRequestException(label + " numbers must be at most " + MAX_NUMBER_LENGTH + " characters (GST rule) - this format renders "
					+ (renderedLength + literalLength));
		}
		return value;
	}

	private static String state(String code) {
		String value = blankToNull(code);
		if (value == null) {
			return null;
		}
		value = value.trim();
		if (IndianState.fromCode(value).isEmpty()) {
			throw new InvalidRequestException("Unknown state code " + value);
		}
		return value;
	}

	private static String gstinState(String gstin) {
		return gstin.length() >= 2 && IndianState.fromCode(gstin.substring(0, 2)).isPresent() ? gstin.substring(0, 2) : null;
	}

	private static String pincode(String pincode) {
		String value = blankToNull(pincode);
		if (value == null) {
			return null;
		}
		value = value.trim();
		if (!PINCODE.matcher(value).matches()) {
			throw new InvalidRequestException("Pincode must be 6 digits");
		}
		return value;
	}

	private static String logo(String dataUri) {
		String value = blankToNull(dataUri);
		if (value == null) {
			return null;
		}
		value = value.trim();
		if (value.length() > MAX_LOGO_CHARS) {
			throw new InvalidRequestException("Logo must be at most 200 KB");
		}
		Matcher m = LOGO.matcher(value);
		if (!m.matches()) {
			throw new InvalidRequestException("Logo must be a PNG or JPEG image (base64 data URI)");
		}
		try {
			Base64.getDecoder().decode(m.group(2));
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException("Logo is not valid base64 image data");
		}
		return value;
	}

	private static String blankToNull(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static void requireCurrent(Long requested, Long current, String what) {
		if (requested != null && !requested.equals(current)) {
			throw new StaleUpdateException("The " + what + " was changed by someone else - reload and try again");
		}
	}

	// ---- audit ------------------------------------------------------------------------------------------------------

	private static Map<String, Object> snapshot(PlatformCompanyProfile p) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("legalName", p.getLegalName());
		m.put("tradeName", p.getTradeName());
		m.put("addressLine1", p.getAddressLine1());
		m.put("addressLine2", p.getAddressLine2());
		m.put("city", p.getCity());
		m.put("stateCode", p.getStateCode());
		m.put("pincode", p.getPincode());
		m.put("gstin", p.getGstin());
		m.put("pan", p.getPan());
		m.put("bankName", p.getBankName());
		m.put("bankAccountNumber", mask(p.getBankAccountNumber()));
		m.put("bankIfsc", p.getBankIfsc());
		m.put("bankBranch", p.getBankBranch());
		m.put("logo", p.getLogoDataUri() == null ? null : "[logo " + p.getLogoDataUri().hashCode() + "]");
		m.put("invoiceNumberFormat", p.getInvoiceNumberFormat());
		m.put("creditNoteNumberFormat", p.getCreditNoteNumberFormat());
		m.put("defaultSac", p.getDefaultSac());
		m.put("defaultGstRate", p.getDefaultGstRate() == null ? null : p.getDefaultGstRate().toPlainString());
		m.put("paymentTermsDays", p.getPaymentTermsDays());
		m.put("invoiceFooter", p.getInvoiceFooter());
		return m;
	}

	private static Map<String, Object> snapshot(OrganisationBillingProfile p) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("legalName", p.getLegalName());
		m.put("addressLine1", p.getAddressLine1());
		m.put("addressLine2", p.getAddressLine2());
		m.put("city", p.getCity());
		m.put("stateCode", p.getStateCode());
		m.put("pincode", p.getPincode());
		m.put("gstin", p.getGstin());
		m.put("contactName", p.getContactName());
		m.put("contactEmail", p.getContactEmail());
		m.put("contactPhone", p.getContactPhone());
		m.put("poNumber", p.getPoNumber());
		return m;
	}

	private static String mask(String accountNumber) {
		if (accountNumber == null) {
			return null;
		}
		return accountNumber.length() <= 4 ? "****" : "****" + accountNumber.substring(accountNumber.length() - 4);
	}

	/** Same TenantContext-borrow as BillingService.subscribe(): a platform request carries no organisation of its own. */
	private void recordDiff(String entityType, Long entityId, Long organisationId, Map<String, Object> before, Map<String, Object> after) {
		Map<String, Object> changedBefore = new LinkedHashMap<>();
		Map<String, Object> changedAfter = new LinkedHashMap<>();
		after.forEach((field, value) -> {
			if (!Objects.equals(before.get(field), value)) {
				changedBefore.put(field, before.get(field));
				changedAfter.put(field, value);
			}
		});
		if (changedAfter.isEmpty()) {
			return;
		}
		Long previousOrganisationId = TenantContext.getOrganisationId();
		Long previousActorId = TenantContext.getActorId();
		try {
			TenantContext.set(organisationId, previousActorId);
			auditLogService.record(entityType, entityId, PROFILE_UPDATE, changedBefore, changedAfter);
		} finally {
			TenantContext.set(previousOrganisationId, previousActorId);
		}
	}
}
