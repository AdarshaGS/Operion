package com.operion.billing.api;

/** Full replacement of an organisation's billing profile. Blank strings are treated as "not set". */
public record OrganisationBillingProfileRequest(
		String legalName, String addressLine1, String addressLine2, String city, String stateCode, String pincode, String gstin,
		String contactName, String contactEmail, String contactPhone, String poNumber, Long version) {
}
