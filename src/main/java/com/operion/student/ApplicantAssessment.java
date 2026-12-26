package com.operion.student;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** The entrance assessment result of one applicant (at most one row per applicant). */
@Getter
@Entity
@Table(name = "applicant_assessments")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ApplicantAssessment extends TenantScopedEntity {

	public enum Outcome { PASS, FAIL, PENDING }

	@OneToOne(optional = false)
	@JoinColumn(name = "applicant_id", updatable = false)
	private Applicant applicant;

	@Column(name = "assessed_on", nullable = false)
	private LocalDate assessedOn;

	@Column(name = "total_score", nullable = false, precision = 8, scale = 2)
	private BigDecimal totalScore;

	@Column(name = "max_score", nullable = false, precision = 8, scale = 2)
	private BigDecimal maxScore;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private Outcome outcome;

	@Column(length = 1000)
	private String remarks;

	@Column(name = "assessed_by_user_id")
	private Long assessedByUserId;

	public ApplicantAssessment(Applicant applicant) {
		this.applicant = applicant;
	}

	public void record(LocalDate assessedOn, BigDecimal totalScore, BigDecimal maxScore, Outcome outcome, String remarks,
			Long assessedByUserId) {
		this.assessedOn = assessedOn;
		this.totalScore = totalScore;
		this.maxScore = maxScore;
		this.outcome = outcome;
		this.remarks = remarks;
		this.assessedByUserId = assessedByUserId;
	}
}
