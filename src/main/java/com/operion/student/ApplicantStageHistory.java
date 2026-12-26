package com.operion.student;

import java.time.Instant;

import com.operion.common.TenantScopedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Insert-only record of one applicant stage move. */
@Getter
@Entity
@Table(name = "applicant_stage_history")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ApplicantStageHistory extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "applicant_id", updatable = false)
	private Applicant applicant;

	@Enumerated(EnumType.STRING)
	@Column(name = "from_status", length = 20, updatable = false)
	private ApplicantStatus fromStatus;

	@Enumerated(EnumType.STRING)
	@Column(name = "to_status", nullable = false, length = 20, updatable = false)
	private ApplicantStatus toStatus;

	@Column(updatable = false)
	private String reason;

	@Column(updatable = false)
	private String notes;

	@Column(name = "changed_by_user_id", updatable = false)
	private Long changedByUserId;

	@Column(name = "changed_at", nullable = false, updatable = false)
	private Instant changedAt;

	public ApplicantStageHistory(Applicant applicant, ApplicantStatus fromStatus, ApplicantStatus toStatus, String reason,
			String notes, Long changedByUserId) {
		this.applicant = applicant;
		this.fromStatus = fromStatus;
		this.toStatus = toStatus;
		this.reason = reason;
		this.notes = notes;
		this.changedByUserId = changedByUserId;
		this.changedAt = Instant.now();
	}
}
