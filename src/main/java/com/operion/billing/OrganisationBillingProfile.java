package com.operion.billing;

import com.operion.billing.api.OrganisationBillingProfileRequest;
import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import com.operion.organisation.Organisation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** How a school is billed (the invoice recipient): legal identity, address, GSTIN if registered, contacts. One per organisation. */
@Getter
@Entity
@Table(name = "organisation_billing_profiles")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class OrganisationBillingProfile extends BaseEntity {

	@OneToOne(optional = false)
	@JoinColumn(name = "organisation_id", nullable = false, unique = true)
	private Organisation organisation;

	@Column(name = "legal_name", length = 200)
	private String legalName;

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

	@Column(name = "contact_name", length = 150)
	private String contactName;

	@Column(name = "contact_email", length = 200)
	private String contactEmail;

	@Column(name = "contact_phone", length = 30)
	private String contactPhone;

	@Column(name = "po_number", length = 60)
	private String poNumber;

	@Version
	@Column(nullable = false)
	private Long version;

	public OrganisationBillingProfile(Organisation organisation) {
		this.organisation = organisation;
	}

	/** Applies already-validated, already-normalised values. */
	void apply(OrganisationBillingProfileRequest r) {
		this.legalName = r.legalName();
		this.addressLine1 = r.addressLine1();
		this.addressLine2 = r.addressLine2();
		this.city = r.city();
		this.stateCode = r.stateCode();
		this.pincode = r.pincode();
		this.gstin = r.gstin();
		this.contactName = r.contactName();
		this.contactEmail = r.contactEmail();
		this.contactPhone = r.contactPhone();
		this.poNumber = r.poNumber();
	}
}
