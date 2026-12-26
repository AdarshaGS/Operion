package com.operion.student;

import java.math.BigDecimal;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** One scored part (e.g. "Maths", "Interview") of an applicant's assessment. */
@Getter
@Entity
@Table(name = "applicant_assessment_components")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ApplicantAssessmentComponent extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "assessment_id", updatable = false)
	private ApplicantAssessment assessment;

	@Column(nullable = false, length = 100)
	private String name;

	@Column(nullable = false, precision = 8, scale = 2)
	private BigDecimal score;

	@Column(name = "max_score", nullable = false, precision = 8, scale = 2)
	private BigDecimal maxScore;

	public ApplicantAssessmentComponent(ApplicantAssessment assessment, String name, BigDecimal score, BigDecimal maxScore) {
		this.assessment = assessment;
		this.name = name;
		this.score = score;
		this.maxScore = maxScore;
	}
}
