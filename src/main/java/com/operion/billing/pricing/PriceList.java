package com.operion.billing.pricing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.CascadeType;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embeddable;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One immutable version of the platform price list. Global (not organisation-scoped); "current" is the highest list version. */
@Getter
@Entity
@Table(name = "price_lists")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PriceList extends BaseEntity {

	@Column(name = "list_version", nullable = false, unique = true)
	private int listVersion;

	@Column(name = "minimum_annual_amount", nullable = false, precision = 12, scale = 2)
	private BigDecimal minimumAnnualAmount;

	@Column(name = "setup_fee", nullable = false, precision = 12, scale = 2)
	private BigDecimal setupFee;

	@Column(name = "terms_per_year", nullable = false)
	private int termsPerYear;

	@Column(name = "quote_terms", nullable = false, columnDefinition = "text")
	private String quoteTerms;

	@Column(name = "change_note", length = 300)
	private String changeNote;

	@Column(name = "published_at", nullable = false)
	private Instant publishedAt;

	@Column(name = "published_by_platform_admin_id")
	private Long publishedByPlatformAdminId;

	@OneToMany(cascade = CascadeType.ALL, fetch = FetchType.EAGER, orphanRemoval = true)
	@JoinColumn(name = "price_list_id", nullable = false)
	@OrderBy("sortOrder ASC")
	private List<PriceListPack> packs = new ArrayList<>();

	@ElementCollection(fetch = FetchType.EAGER)
	@CollectionTable(name = "price_list_discount_slabs", joinColumns = @JoinColumn(name = "price_list_id"))
	@OrderBy("minStudents ASC")
	private Set<DiscountSlab> discountSlabs = new LinkedHashSet<>();

	public PriceList(int listVersion, BigDecimal minimumAnnualAmount, BigDecimal setupFee, int termsPerYear, String quoteTerms,
			String changeNote, Instant publishedAt, Long publishedByPlatformAdminId, List<PriceListPack> packs, List<DiscountSlab> slabs) {
		this.listVersion = listVersion;
		this.minimumAnnualAmount = minimumAnnualAmount;
		this.setupFee = setupFee;
		this.termsPerYear = termsPerYear;
		this.quoteTerms = quoteTerms;
		this.changeNote = changeNote;
		this.publishedAt = publishedAt;
		this.publishedByPlatformAdminId = publishedByPlatformAdminId;
		this.packs.addAll(packs);
		this.discountSlabs.addAll(slabs);
	}

	public PriceListPack corePack() {
		return packs.stream().filter(PriceListPack::isCore).findFirst().orElseThrow();
	}

	/** A volume discount: from {@code minStudents} students the per-student rate is reduced by {@code discountPercent}. */
	@Embeddable
	public record DiscountSlab(@Column(name = "min_students", nullable = false) int minStudents,
			@Column(name = "discount_percent", nullable = false, precision = 5, scale = 2) BigDecimal discountPercent) {
	}
}
