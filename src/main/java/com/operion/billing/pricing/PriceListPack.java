package com.operion.billing.pricing;

import java.math.BigDecimal;
import java.util.LinkedHashSet;
import java.util.Set;

import com.operion.common.BaseEntity;
import com.operion.common.persistence.PlatformPlane;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** A sellable bundle of modules inside one price list version. Immutable once the list is published. */
@Getter
@Entity
@Table(name = "price_list_packs")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@PlatformPlane
public class PriceListPack extends BaseEntity {

	@Column(nullable = false, length = 30)
	private String code;

	@Column(nullable = false, length = 100)
	private String name;

	@Column(length = 300)
	private String description;

	@Column(name = "core", nullable = false)
	private boolean core;

	@Column(name = "price_per_student_per_year", nullable = false, precision = 10, scale = 2)
	private BigDecimal pricePerStudentPerYear;

	@Column(name = "sort_order", nullable = false)
	private int sortOrder;

	/** {@code AppModule} codes. */
	@ElementCollection(fetch = FetchType.EAGER)
	@CollectionTable(name = "price_list_pack_modules", joinColumns = @JoinColumn(name = "pack_id"))
	@Column(name = "module_code", nullable = false, length = 40)
	private Set<String> modules = new LinkedHashSet<>();

	public PriceListPack(String code, String name, String description, boolean core, BigDecimal pricePerStudentPerYear, int sortOrder,
			Set<String> modules) {
		this.code = code;
		this.name = name;
		this.description = description;
		this.core = core;
		this.pricePerStudentPerYear = pricePerStudentPerYear;
		this.sortOrder = sortOrder;
		this.modules.addAll(modules);
	}
}
