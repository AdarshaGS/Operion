package com.operion.billing;

import java.math.BigDecimal;

import com.operion.billing.api.CompanyProfileRequest;
import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** The platform's own (supplier) details printed on every tax invoice. A single row; editable at any time. */
@Getter
@Entity
@Table(name = "platform_company_profile")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PlatformCompanyProfile extends BaseEntity {

	public static final String DEFAULT_INVOICE_FORMAT = "OP/{FY}/{SEQ:4}";
	public static final String DEFAULT_CREDIT_NOTE_FORMAT = "OP/CN/{FY}/{SEQ:3}";

	@Column(name = "legal_name", length = 200)
	private String legalName;

	@Column(name = "trade_name", length = 200)
	private String tradeName;

	@Column(name = "address_line1", length = 200)
	private String addressLine1;

	@Column(name = "address_line2", length = 200)
	private String addressLine2;

	@Column(length = 100)
	private String city;

	@Column(name = "state_code", length = 2, columnDefinition = "char(2)")
	private String stateCode;

	@Column(length = 6)
	private String pincode;

	@Column(length = 15)
	private String gstin;

	@Column(length = 10)
	private String pan;

	@Column(name = "bank_name", length = 100)
	private String bankName;

	@Column(name = "bank_account_number", length = 30)
	private String bankAccountNumber;

	@Column(name = "bank_ifsc", length = 11)
	private String bankIfsc;

	@Column(name = "bank_branch", length = 100)
	private String bankBranch;

	@Column(name = "logo_data_uri", columnDefinition = "mediumtext")
	private String logoDataUri;

	@Column(name = "invoice_number_format", nullable = false, length = 60)
	private String invoiceNumberFormat = DEFAULT_INVOICE_FORMAT;

	@Column(name = "credit_note_number_format", nullable = false, length = 60)
	private String creditNoteNumberFormat = DEFAULT_CREDIT_NOTE_FORMAT;

	@Column(name = "default_sac", length = 8)
	private String defaultSac;

	@Column(name = "default_gst_rate", nullable = false, precision = 5, scale = 2)
	private BigDecimal defaultGstRate = new BigDecimal("18.00");

	@Column(name = "payment_terms_days", nullable = false)
	private int paymentTermsDays = 15;

	@Column(name = "invoice_footer", columnDefinition = "text")
	private String invoiceFooter;

	@Version
	@Column(nullable = false)
	private Long version;

	/** Applies already-validated, already-normalised values. */
	void apply(CompanyProfileRequest r) {
		this.legalName = r.legalName();
		this.tradeName = r.tradeName();
		this.addressLine1 = r.addressLine1();
		this.addressLine2 = r.addressLine2();
		this.city = r.city();
		this.stateCode = r.stateCode();
		this.pincode = r.pincode();
		this.gstin = r.gstin();
		this.pan = r.pan();
		this.bankName = r.bankName();
		this.bankAccountNumber = r.bankAccountNumber();
		this.bankIfsc = r.bankIfsc();
		this.bankBranch = r.bankBranch();
		this.logoDataUri = r.logoDataUri();
		this.invoiceNumberFormat = r.invoiceNumberFormat();
		this.creditNoteNumberFormat = r.creditNoteNumberFormat();
		this.defaultSac = r.defaultSac();
		this.defaultGstRate = r.defaultGstRate();
		this.paymentTermsDays = r.paymentTermsDays();
		this.invoiceFooter = r.invoiceFooter();
	}
}
