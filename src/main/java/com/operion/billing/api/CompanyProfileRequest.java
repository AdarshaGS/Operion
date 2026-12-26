package com.operion.billing.api;

import java.math.BigDecimal;

/** Full replacement of the platform's own company profile. Blank strings are treated as "not set". */
public record CompanyProfileRequest(
		String legalName, String tradeName, String addressLine1, String addressLine2, String city, String stateCode, String pincode,
		String gstin, String pan, String bankName, String bankAccountNumber, String bankIfsc, String bankBranch, String logoDataUri,
		String invoiceNumberFormat, String creditNoteNumberFormat, String defaultSac, BigDecimal defaultGstRate,
		Integer paymentTermsDays, String invoiceFooter, Long version) {
}
