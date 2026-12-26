package com.operion.student;

import java.time.LocalDate;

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

/** Insert-only record of one follow-up contact with an applicant. */
@Getter
@Entity
@Table(name = "applicant_follow_ups")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ApplicantFollowUp extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "applicant_id", updatable = false)
	private Applicant applicant;

	@Column(name = "follow_up_date", nullable = false, updatable = false)
	private LocalDate followUpDate;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20, updatable = false)
	private FollowUpChannel channel;

	@Column(length = 2000, updatable = false)
	private String notes;

	@Column(length = 500, updatable = false)
	private String outcome;

	@Column(name = "next_follow_up_date", updatable = false)
	private LocalDate nextFollowUpDate;

	@Column(name = "assigned_user_id", updatable = false)
	private Long assignedUserId;

	public ApplicantFollowUp(Applicant applicant, LocalDate followUpDate, FollowUpChannel channel, String notes,
			String outcome, LocalDate nextFollowUpDate, Long assignedUserId) {
		this.applicant = applicant;
		this.followUpDate = followUpDate;
		this.channel = channel;
		this.notes = notes;
		this.outcome = outcome;
		this.nextFollowUpDate = nextFollowUpDate;
		this.assignedUserId = assignedUserId;
	}
}
