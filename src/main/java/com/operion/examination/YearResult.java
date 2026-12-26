package com.operion.examination;

import java.time.Instant;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One row per (enrolment, academic year): the outcome computed from the latest published FINAL report card, plus an
 * optional human override with a reason. The computed value is re-derived by YearResultService.compute(); the override
 * is kept across recomputes. Plain id columns, like the other result snapshots, so the row survives later section moves.
 */
@Getter
@Entity
@Table(name = "year_results")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class YearResult extends TenantScopedEntity {

	@Column(name = "academic_year_id", nullable = false)
	private Long academicYearId;

	@Column(name = "section_id", nullable = false)
	private Long sectionId;

	@Column(name = "enrollment_id", nullable = false)
	private Long enrollmentId;

	@Column(name = "student_id", nullable = false)
	private Long studentId;

	@Enumerated(EnumType.STRING)
	@Column(name = "computed_outcome", nullable = false, length = 20)
	private YearResultOutcome computedOutcome;

	@Enumerated(EnumType.STRING)
	@Column(name = "override_outcome", length = 20)
	private YearResultOutcome overrideOutcome;

	@Column(name = "override_reason", length = 500)
	private String overrideReason;

	@Column(name = "override_by_user_id")
	private Long overrideByUserId;

	@Column(name = "override_at")
	private Instant overrideAt;

	@Column(name = "computed_at", nullable = false)
	private Instant computedAt;

	public YearResult(Long academicYearId, Long sectionId, Long enrollmentId, Long studentId, YearResultOutcome computedOutcome) {
		this.academicYearId = academicYearId;
		this.sectionId = sectionId;
		this.enrollmentId = enrollmentId;
		this.studentId = studentId;
		this.computedOutcome = computedOutcome;
		this.computedAt = Instant.now();
	}

	/** The override when one is set, otherwise the computed outcome. */
	public YearResultOutcome getEffectiveOutcome() {
		return overrideOutcome != null ? overrideOutcome : computedOutcome;
	}

	void recompute(Long sectionId, YearResultOutcome computedOutcome) {
		this.sectionId = sectionId;
		this.computedOutcome = computedOutcome;
		this.computedAt = Instant.now();
	}

	void override(YearResultOutcome outcome, String reason, Long userId) {
		this.overrideOutcome = outcome;
		this.overrideReason = reason;
		this.overrideByUserId = userId;
		this.overrideAt = Instant.now();
	}
}
