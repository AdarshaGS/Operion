package com.operion.payroll;

import java.math.BigDecimal;

import com.operion.common.TenantScopedEntity;
import com.operion.hr.StaffProfile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Statutory identifiers and tax regime of one staff member. PAN is sensitive: responses mask it unless the full detail is requested. */
@Getter
@Entity
@Table(name = "staff_statutory_details")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffStatutoryDetail extends TenantScopedEntity {

	@OneToOne(optional = false)
	@JoinColumn(name = "staff_profile_id")
	private StaffProfile staffProfile;

	@Column(length = 10)
	private String pan;

	@Column(length = 12)
	private String uan;

	@Column(name = "esi_number", length = 17)
	private String esiNumber;

	@Column(name = "pf_opt_out", nullable = false)
	private boolean pfOptOut;

	@Column(name = "tax_regime", nullable = false, length = 10)
	private String taxRegime = "NEW";

	/** Stored for phase 10 (TDS); not used by PF/ESI/PT. */
	@Column(name = "old_regime_annual_declared", precision = 12, scale = 2)
	private BigDecimal oldRegimeAnnualDeclared;

	@Version
	private Long version;

	public StaffStatutoryDetail(StaffProfile staffProfile) {
		this.staffProfile = staffProfile;
	}

	public void apply(String pan, String uan, String esiNumber, boolean pfOptOut, String taxRegime, BigDecimal oldRegimeAnnualDeclared) {
		this.pan = pan;
		this.uan = uan;
		this.esiNumber = esiNumber;
		this.pfOptOut = pfOptOut;
		this.taxRegime = taxRegime;
		this.oldRegimeAnnualDeclared = oldRegimeAnnualDeclared;
	}
}
