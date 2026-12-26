package com.operion.billing;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One immutable version of the platform's pricing model. Global (not organisation-scoped); "current" is the highest version. */
@Getter
@Entity
@Table(name = "pricing_models")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PricingModel extends BaseEntity {

	@Column(nullable = false, unique = true)
	private int version;

	@Enumerated(EnumType.STRING)
	@Column(name = "calculation_method", nullable = false, length = 20)
	private PricingCalculationMethod calculationMethod;

	@Column(name = "minimum_annual_price", nullable = false, precision = 12, scale = 2)
	private BigDecimal minimumAnnualPrice;

	@Column(name = "terms_per_year", nullable = false)
	private int termsPerYear;

	/** Newline-separated lines. */
	@Column(columnDefinition = "text")
	private String notes;

	@Column(name = "created_by_platform_admin_id")
	private Long createdByPlatformAdminId;

	@OneToMany(cascade = CascadeType.ALL, fetch = FetchType.EAGER, orphanRemoval = true)
	@JoinColumn(name = "pricing_model_id", nullable = false)
	@OrderBy("sortOrder ASC")
	private List<PricingModelSlab> slabs = new ArrayList<>();

	public PricingModel(int version, PricingCalculationMethod calculationMethod, BigDecimal minimumAnnualPrice, int termsPerYear,
			String notes, Long createdByPlatformAdminId, List<PricingModelSlab> slabs) {
		this.version = version;
		this.calculationMethod = calculationMethod;
		this.minimumAnnualPrice = minimumAnnualPrice;
		this.termsPerYear = termsPerYear;
		this.notes = notes;
		this.createdByPlatformAdminId = createdByPlatformAdminId;
		this.slabs.addAll(slabs);
	}
}
