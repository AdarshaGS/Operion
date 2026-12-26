package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One Professional Tax slab of a state, effective-dated (see {@link StatutoryCalculator} for how a slab is chosen). */
@Getter
@Entity
@Table(name = "pt_slabs")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PtSlab extends TenantScopedEntity {

	@Column(nullable = false, length = 50)
	private String state;

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	@Column(name = "min_gross", nullable = false, precision = 12, scale = 2)
	private BigDecimal minGross;

	@Column(name = "max_gross", precision = 12, scale = 2)
	private BigDecimal maxGross;

	@Column(name = "monthly_amount", nullable = false, precision = 12, scale = 2)
	private BigDecimal monthlyAmount;

	// V82 creates this as TINYINT; tell Hibernate so schema validation passes on MySQL.
	@JdbcTypeCode(SqlTypes.TINYINT)
	@Column(name = "month_override")
	private Integer monthOverride;

	@Column(name = "month_override_amount", precision = 12, scale = 2)
	private BigDecimal monthOverrideAmount;

	public PtSlab(String state, LocalDate effectiveFrom, StatutoryCalculator.Slab slab) {
		this.state = state;
		this.effectiveFrom = effectiveFrom;
		this.minGross = slab.minGross();
		this.maxGross = slab.maxGross();
		this.monthlyAmount = slab.monthlyAmount();
		this.monthOverride = slab.monthOverride();
		this.monthOverrideAmount = slab.monthOverrideAmount();
	}

	public StatutoryCalculator.Slab toSlab() {
		return new StatutoryCalculator.Slab(minGross, maxGross, monthlyAmount, monthOverride, monthOverrideAmount);
	}
}
