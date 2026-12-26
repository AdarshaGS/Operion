package com.operion.billing.api;

import java.math.BigDecimal;

import com.operion.billing.BillingProfileService;
import com.operion.billing.OrganisationBillingProfile;
import com.operion.billing.PlatformCompanyProfile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * The platform's own company profile and each school's billing profile. Platform admins edit these, so PAN and the bank account
 * number are returned in full. Auth is the platform JWT interceptor on /api/v1/platform/**.
 */
@RestController
public class BillingProfileController {

	public record CompanyProfileResponse(
			String legalName, String tradeName, String addressLine1, String addressLine2, String city, String stateCode, String pincode,
			String gstin, String pan, String bankName, String bankAccountNumber, String bankIfsc, String bankBranch, String logoDataUri,
			String invoiceNumberFormat, String creditNoteNumberFormat, String defaultSac, BigDecimal defaultGstRate,
			int paymentTermsDays, String invoiceFooter, Long version) {

		static CompanyProfileResponse from(PlatformCompanyProfile p) {
			return new CompanyProfileResponse(p.getLegalName(), p.getTradeName(), p.getAddressLine1(), p.getAddressLine2(), p.getCity(),
					p.getStateCode(), p.getPincode(), p.getGstin(), p.getPan(), p.getBankName(), p.getBankAccountNumber(), p.getBankIfsc(),
					p.getBankBranch(), p.getLogoDataUri(), p.getInvoiceNumberFormat(), p.getCreditNoteNumberFormat(), p.getDefaultSac(),
					p.getDefaultGstRate(), p.getPaymentTermsDays(), p.getInvoiceFooter(), p.getVersion());
		}
	}

	public record OrganisationBillingProfileResponse(
			Long organisationId, String legalName, String addressLine1, String addressLine2, String city, String stateCode, String pincode,
			String gstin, String contactName, String contactEmail, String contactPhone, String poNumber, Long version) {

		static OrganisationBillingProfileResponse from(OrganisationBillingProfile p) {
			return new OrganisationBillingProfileResponse(p.getOrganisation().getId(), p.getLegalName(), p.getAddressLine1(), p.getAddressLine2(),
					p.getCity(), p.getStateCode(), p.getPincode(), p.getGstin(), p.getContactName(), p.getContactEmail(), p.getContactPhone(),
					p.getPoNumber(), p.getVersion());
		}
	}

	private final BillingProfileService profileService;

	public BillingProfileController(BillingProfileService profileService) {
		this.profileService = profileService;
	}

	/** Always 200: an empty profile is created on first read. */
	@GetMapping("/api/v1/platform/billing/company-profile")
	public CompanyProfileResponse companyProfile() {
		return CompanyProfileResponse.from(profileService.getCompanyProfile());
	}

	@PutMapping("/api/v1/platform/billing/company-profile")
	public CompanyProfileResponse updateCompanyProfile(@RequestBody CompanyProfileRequest request) {
		return CompanyProfileResponse.from(profileService.updateCompanyProfile(request));
	}

	/** 404 with an empty body when the school has no billing profile yet (the UI then shows an empty form and PUTs to create it). */
	@GetMapping("/api/v1/platform/organisations/{organisationId}/billing-profile")
	public ResponseEntity<OrganisationBillingProfileResponse> organisationProfile(@PathVariable Long organisationId) {
		return profileService.findOrganisationProfile(organisationId).map(OrganisationBillingProfileResponse::from).map(ResponseEntity::ok)
				.orElseGet(() -> ResponseEntity.notFound().build());
	}

	@PutMapping("/api/v1/platform/organisations/{organisationId}/billing-profile")
	public OrganisationBillingProfileResponse upsertOrganisationProfile(@PathVariable Long organisationId,
			@RequestBody OrganisationBillingProfileRequest request) {
		return OrganisationBillingProfileResponse.from(profileService.upsertOrganisationProfile(organisationId, request));
	}
}
