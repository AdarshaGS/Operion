package com.operion.payroll;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * A salary raise confirmed for one person after an appraisal cycle closed. The raise itself is the new salary structure
 * version it points to; this row keeps the cycle it came from and the basic before and after, one per person per cycle.
 */
@Getter
@Entity
@Table(name = "appraisal_raises", uniqueConstraints = @UniqueConstraint(name = "uq_appraisal_raises_cycle_person", columnNames = { "cycle_id", "person_id" }))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppraisalRaise extends TenantScopedEntity {

	@Column(name = "cycle_id", nullable = false)
	private Long cycleId;

	@Column(name = "person_id", nullable = false)
	private Long personId;

	@Column(name = "staff_profile_id", nullable = false)
	private Long staffProfileId;

	@Column(name = "salary_structure_id", nullable = false)
	private Long salaryStructureId;

	@Column(name = "old_basic", nullable = false, precision = 14, scale = 2)
	private BigDecimal oldBasic;

	@Column(name = "new_basic", nullable = false, precision = 14, scale = 2)
	private BigDecimal newBasic;

	@Column(name = "effective_from", nullable = false)
	private LocalDate effectiveFrom;

	/** Set only when the school owner raised someone who was not eligible; null otherwise. */
	@Column(name = "override_reason", length = 500)
	private String overrideReason;

	public AppraisalRaise(Long cycleId, Long personId, Long staffProfileId, Long salaryStructureId, BigDecimal oldBasic,
			BigDecimal newBasic, LocalDate effectiveFrom) {
		this(cycleId, personId, staffProfileId, salaryStructureId, oldBasic, newBasic, effectiveFrom, null);
	}

	public AppraisalRaise(Long cycleId, Long personId, Long staffProfileId, Long salaryStructureId, BigDecimal oldBasic,
			BigDecimal newBasic, LocalDate effectiveFrom, String overrideReason) {
		this.overrideReason = overrideReason;
		this.cycleId = cycleId;
		this.personId = personId;
		this.staffProfileId = staffProfileId;
		this.salaryStructureId = salaryStructureId;
		this.oldBasic = oldBasic;
		this.newBasic = newBasic;
		this.effectiveFrom = effectiveFrom;
	}
}
