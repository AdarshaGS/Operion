package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.UnaryOperator;

import com.operion.audit.AuditLog;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.billing.api.CompanyProfileRequest;
import com.operion.billing.api.OrganisationBillingProfileRequest;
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
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class BillingProfileServiceTest {

	@Autowired
	private PlatformCompanyProfileRepository companyRepository;
	@Autowired
	private OrganisationBillingProfileRepository orgProfileRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;

	private BillingProfileService service;
	private Organisation organisation;

	@BeforeEach
	void setUp() {
		orgProfileRepository.deleteAll();
		companyRepository.deleteAll();
		auditLogRepository.deleteAll();
		service = new BillingProfileService(companyRepository, orgProfileRepository, organisationRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()));
		organisation = organisationRepository.save(new Organisation("Billing School", "Billing School Trust", "bs-" + UUID.randomUUID()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private static CompanyProfileRequest company(UnaryOperator<Builder> tweak) {
		return tweak.apply(new Builder()).build();
	}

	/** Mutable helper so each test changes one field of an otherwise valid request. */
	private static final class Builder {
		String stateCode = "29", pincode = "560001", gstin = "29ABCDE1234F1ZW", pan = "ABCDE1234F", ifsc = "HDFC0001234", logo = null,
				invoiceFormat = "OP/{FY}/{SEQ:4}", cnFormat = "OP/CN/{FY}/{SEQ:3}", sac = null;
		BigDecimal rate = new BigDecimal("18");
		Integer terms = 15;
		Long version = null;

		CompanyProfileRequest build() {
			return new CompanyProfileRequest("Operion Pvt Ltd", "Operion", "1 MG Road", null, "Bengaluru", stateCode, pincode, gstin, pan,
					"HDFC", "123456789012", ifsc, "MG Road", logo, invoiceFormat, cnFormat, sac, rate, terms, "Thank you", version);
		}
	}

	private static OrganisationBillingProfileRequest orgRequest(String state, String gstin, String email, String pincode, Long version) {
		return new OrganisationBillingProfileRequest("School Trust", "2 Main St", null, "Mumbai", state, pincode, gstin, "Asha", email,
				"9999999999", "PO-1", version);
	}

	private void assertRejected(CompanyProfileRequest request, String messagePart) {
		assertThatThrownBy(() -> service.updateCompanyProfile(request)).isInstanceOf(InvalidRequestException.class).hasMessageContaining(messagePart);
	}

	@Test
	void getCompanyProfileCreatesDefaultsWhenMissing() {
		PlatformCompanyProfile p = service.getCompanyProfile();
		assertThat(p.getInvoiceNumberFormat()).isEqualTo("OP/{FY}/{SEQ:4}");
		assertThat(p.getCreditNoteNumberFormat()).isEqualTo("OP/CN/{FY}/{SEQ:3}");
		assertThat(p.getDefaultGstRate()).isEqualByComparingTo("18");
		assertThat(p.getPaymentTermsDays()).isEqualTo(15);
		assertThat(p.getDefaultSac()).isNull();
		assertThat(service.getCompanyProfile().getId()).isEqualTo(p.getId());
	}

	@Test
	void validCompanyProfileIsSavedAndAudited() {
		TenantContext.set(null, 7L);
		PlatformCompanyProfile saved = service.updateCompanyProfile(company(b -> b));
		assertThat(saved.getGstin()).isEqualTo("29ABCDE1234F1ZW");
		assertThat(saved.getStateCode()).isEqualTo("29");

		List<AuditLog> logs = auditLogRepository.findAll();
		assertThat(logs).hasSize(1);
		assertThat(logs.get(0).getAction()).isEqualTo("PROFILE_UPDATE");
		assertThat(logs.get(0).getAfterValue()).contains("29ABCDE1234F1ZW").doesNotContain("123456789012");
		assertThat(TenantContext.getOrganisationId()).isNull();
	}

	@Test
	void unchangedSaveWritesNoAuditRowAndSecondEditLogsOnlyTheDiff() {
		service.updateCompanyProfile(company(b -> b));
		auditLogRepository.deleteAll();
		PlatformCompanyProfile current = service.getCompanyProfile();
		service.updateCompanyProfile(company(b -> { b.version = current.getVersion(); return b; }));
		assertThat(auditLogRepository.findAll()).isEmpty();

		PlatformCompanyProfile again = service.getCompanyProfile();
		service.updateCompanyProfile(company(b -> { b.terms = 30; b.version = again.getVersion(); return b; }));
		List<AuditLog> logs = auditLogRepository.findAll();
		assertThat(logs).hasSize(1);
		assertThat(logs.get(0).getAfterValue()).contains("paymentTermsDays").doesNotContain("gstin");
	}

	@Test
	void staleVersionIsRejected() {
		service.updateCompanyProfile(company(b -> b));
		assertThatThrownBy(() -> service.updateCompanyProfile(company(b -> { b.version = 99L; return b; })))
				.isInstanceOf(StaleUpdateException.class);
	}

	@Test
	void blankFieldsBecomeNullAndDefaultsApply() {
		PlatformCompanyProfile saved = service.updateCompanyProfile(new CompanyProfileRequest("  ", null, "", null, null, "", "", "", "", null,
				null, "", null, "", "", "", "", null, null, null, null));
		assertThat(saved.getLegalName()).isNull();
		assertThat(saved.getGstin()).isNull();
		assertThat(saved.getInvoiceNumberFormat()).isEqualTo("OP/{FY}/{SEQ:4}");
		assertThat(saved.getDefaultGstRate()).isEqualByComparingTo("18");
		assertThat(saved.getPaymentTermsDays()).isEqualTo(15);
	}

	@Test
	void gstinIsNormalisedAndStateDerivedWhenMissing() {
		PlatformCompanyProfile saved = service.updateCompanyProfile(company(b -> { b.gstin = " 29abcde1234f1zw "; b.stateCode = null; return b; }));
		assertThat(saved.getGstin()).isEqualTo("29ABCDE1234F1ZW");
		assertThat(saved.getStateCode()).isEqualTo("29");
	}

	@Test
	void rejectsInvalidCompanyFields() {
		assertRejected(company(b -> { b.gstin = "29ABCDE1234F1Z5"; return b; }), "checksum");
		assertRejected(company(b -> { b.stateCode = "27"; return b; }), "does not match");
		assertRejected(company(b -> { b.pan = "ZZZZZ9999Z"; return b; }), "PAN");
		assertRejected(company(b -> { b.pan = "bad"; return b; }), "PAN");
		assertRejected(company(b -> { b.stateCode = "99"; return b; }), "state code");
		assertRejected(company(b -> { b.pincode = "5600"; return b; }), "Pincode");
		assertRejected(company(b -> { b.ifsc = "HDFC1001234"; return b; }), "IFSC");
		assertRejected(company(b -> { b.rate = new BigDecimal("28.01"); return b; }), "GST rate");
		assertRejected(company(b -> { b.rate = new BigDecimal("-1"); return b; }), "GST rate");
		assertRejected(company(b -> { b.terms = 366; return b; }), "Payment terms");
		assertRejected(company(b -> { b.terms = -1; return b; }), "Payment terms");
		assertRejected(company(b -> { b.sac = "12"; return b; }), "SAC");
	}

	@Test
	void numberFormatRules() {
		assertRejected(company(b -> { b.invoiceFormat = "OP/{SEQ:4}"; return b; }), "{FY}");
		assertRejected(company(b -> { b.invoiceFormat = "OP/{FY}"; return b; }), "{SEQ");
		assertRejected(company(b -> { b.invoiceFormat = "op/{FY}/{SEQ:4}"; return b; }), "capital letters");
		assertRejected(company(b -> { b.invoiceFormat = "OP {FY}/{SEQ:4}"; return b; }), "capital letters");
		assertRejected(company(b -> { b.invoiceFormat = "OPERION/{FY}/{SEQ:5}"; return b; }), "16 characters");
		assertRejected(company(b -> { b.cnFormat = "{FY}/{SEQ:99}"; return b; }), "sequence width");
		PlatformCompanyProfile ok = service.updateCompanyProfile(company(b -> { b.invoiceFormat = "INV-{FY}-{SEQ:6}"; return b; }));
		assertThat(ok.getInvoiceNumberFormat()).isEqualTo("INV-{FY}-{SEQ:6}");
	}

	@Test
	void logoRules() {
		String png = "data:image/png;base64," + Base64.getEncoder().encodeToString(new byte[] { 1, 2, 3, 4 });
		assertThat(service.updateCompanyProfile(company(b -> { b.logo = png; return b; })).getLogoDataUri()).isEqualTo(png);
		assertRejected(company(b -> { b.logo = "data:image/gif;base64,AAAA"; return b; }), "PNG or JPEG");
		assertRejected(company(b -> { b.logo = "https://x/y.png"; return b; }), "PNG or JPEG");
		String big = "data:image/png;base64," + "A".repeat(200 * 1024);
		assertRejected(company(b -> { b.logo = big; return b; }), "200 KB");
	}

	@Test
	void organisationProfileUpsertValidatesAndAuditsAgainstTheOrganisation() {
		TenantContext.set(null, 5L);
		OrganisationBillingProfile created = service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", "27AAPFU0939F1ZV", "a@b.in", "400001", null));
		assertThat(created.getStateCode()).isEqualTo("27");
		assertThat(service.findOrganisationProfile(organisation.getId())).isPresent();

		OrganisationBillingProfile updated = service.upsertOrganisationProfile(organisation.getId(),
				orgRequest("27", null, "a@b.in", "400001", created.getVersion()));
		assertThat(updated.getGstin()).isNull();
		assertThat(updated.getId()).isEqualTo(created.getId());

		List<AuditLog> logs = auditLogRepository.findAll();
		assertThat(logs).hasSize(2).allMatch(l -> "PROFILE_UPDATE".equals(l.getAction()) && organisation.getId().equals(l.getOrganisationId()));
		assertThat(TenantContext.getOrganisationId()).isNull();
		assertThat(TenantContext.getActorId()).isEqualTo(5L);
	}

	@Test
	void organisationProfileGstinIsOptionalButValidatedWhenGiven() {
		assertThat(service.upsertOrganisationProfile(organisation.getId(), orgRequest(null, null, null, null, null)).getGstin()).isNull();
		Long version = service.findOrganisationProfile(organisation.getId()).orElseThrow().getVersion();
		assertThatThrownBy(() -> service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", "27AAPFU0939F1ZX", null, null, version)))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("checksum");
		assertThatThrownBy(() -> service.upsertOrganisationProfile(organisation.getId(), orgRequest("29", "27AAPFU0939F1ZV", null, null, version)))
				.hasMessageContaining("does not match");
		assertThatThrownBy(() -> service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", null, "not-an-email", null, version)))
				.hasMessageContaining("email");
		assertThatThrownBy(() -> service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", null, null, "12345", version)))
				.hasMessageContaining("Pincode");
	}

	@Test
	void organisationProfileStaleVersionRejected() {
		service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", null, null, null, null));
		assertThatThrownBy(() -> service.upsertOrganisationProfile(organisation.getId(), orgRequest("27", null, null, null, 50L)))
				.isInstanceOf(StaleUpdateException.class);
	}
}
