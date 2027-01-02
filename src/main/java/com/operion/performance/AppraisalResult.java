package com.operion.performance;

import java.time.Instant;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * One person's result in a closed appraisal cycle, frozen when the cycle closed so that later changes to records,
 * metric weights, targets or staff profiles cannot move it. The scorecard (metric set and cells) is kept as JSON.
 */
@Getter
@Entity
@Table(name = "appraisal_results", uniqueConstraints = @UniqueConstraint(name = "uq_appraisal_results_cycle_person", columnNames = { "cycle_id", "person_id" }))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AppraisalResult extends TenantScopedEntity {

	@Column(name = "cycle_id", nullable = false)
	private Long cycleId;

	@Column(name = "person_id", nullable = false)
	private Long personId;

	@Column(name = "overall_score")
	private Double overallScore;

	@Column(name = "presence_percent")
	private Double presencePercent;

	@Column(name = "presence_sample", nullable = false)
	private int presenceSample;

	@Column(name = "manager_rating")
	private Double managerRating;

	@Column(name = "person_name", nullable = false)
	private String personName;

	@Column(name = "employee_code")
	private String employeeCode;

	private String designation;

	private String department;

	@Column(name = "campus_id")
	private Long campusId;

	@Column(name = "metrics_json", nullable = false, columnDefinition = "TEXT")
	private String metricsJson;

	@Column(name = "acknowledged_at")
	private Instant acknowledgedAt;

	public AppraisalResult(Long cycleId, Long personId, Double overallScore, Double presencePercent, int presenceSample,
			Double managerRating, String personName, String employeeCode, String designation, String department, Long campusId,
			String metricsJson) {
		this.cycleId = cycleId;
		this.personId = personId;
		this.overallScore = overallScore;
		this.presencePercent = presencePercent;
		this.presenceSample = presenceSample;
		this.managerRating = managerRating;
		this.personName = personName;
		this.employeeCode = employeeCode;
		this.designation = designation;
		this.department = department;
		this.campusId = campusId;
		this.metricsJson = metricsJson;
	}

	/** Records when the person saw their result; a repeat keeps the first time. Returns true when this call set it. */
	public boolean acknowledge(Instant when) {
		if (acknowledgedAt != null) {
			return false;
		}
		this.acknowledgedAt = when;
		return true;
	}
}
