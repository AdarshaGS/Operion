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

/** Per (section, academic year) finalise lock. FINALISED blocks marks entry/correction and report-card publishing; REOPENED lifts it. */
@Getter
@Entity
@Table(name = "section_result_locks")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SectionResultLock extends TenantScopedEntity {

	@Column(name = "academic_year_id", nullable = false)
	private Long academicYearId;

	@Column(name = "section_id", nullable = false)
	private Long sectionId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 20)
	private SectionResultLockStatus status;

	@Column(name = "finalised_by_user_id")
	private Long finalisedByUserId;

	@Column(name = "finalised_at")
	private Instant finalisedAt;

	@Column(name = "reopened_by_user_id")
	private Long reopenedByUserId;

	@Column(name = "reopened_at")
	private Instant reopenedAt;

	@Column(name = "reopen_reason", length = 500)
	private String reopenReason;

	public SectionResultLock(Long academicYearId, Long sectionId) {
		this.academicYearId = academicYearId;
		this.sectionId = sectionId;
	}

	public boolean isFinalised() {
		return status == SectionResultLockStatus.FINALISED;
	}

	void finalise(Long userId) {
		this.status = SectionResultLockStatus.FINALISED;
		this.finalisedByUserId = userId;
		this.finalisedAt = Instant.now();
	}

	void reopen(Long userId, String reason) {
		this.status = SectionResultLockStatus.REOPENED;
		this.reopenedByUserId = userId;
		this.reopenedAt = Instant.now();
		this.reopenReason = reason;
	}
}
