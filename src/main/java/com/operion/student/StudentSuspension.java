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

/**
 * Insert-only dated suspension / long-leave record. The student's own status stays ACTIVE;
 * the only mutation is setting endedOn once (early end / return).
 */
@Getter
@Entity
@Table(name = "student_suspensions")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StudentSuspension extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "student_id")
	private Student student;

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", nullable = false, length = 20)
	private StudentSuspensionKind kind;

	@Column(name = "from_date", nullable = false)
	private LocalDate fromDate;

	/** Required for SUSPENSION, optional for LONG_LEAVE (open-ended until ended). */
	@Column(name = "to_date")
	private LocalDate toDate;

	@Column(name = "reason", nullable = false, length = 500)
	private String reason;

	@Column(name = "approved_by")
	private Long approvedBy;

	@Column(name = "ended_on")
	private LocalDate endedOn;

	public StudentSuspension(Student student, StudentSuspensionKind kind, LocalDate fromDate, LocalDate toDate,
			String reason, Long approvedBy) {
		this.student = student;
		this.kind = kind;
		this.fromDate = fromDate;
		this.toDate = toDate;
		this.reason = reason;
		this.approvedBy = approvedBy;
	}

	/** The last day this record covers; null = open-ended. An early end wins over the planned end. */
	public LocalDate effectiveEnd() {
		if (endedOn != null) {
			return endedOn;
		}
		return toDate;
	}

	public boolean coversDate(LocalDate date) {
		LocalDate end = effectiveEnd();
		return !date.isBefore(fromDate) && (end == null || !date.isAfter(end));
	}

	void end(LocalDate endedOn) {
		if (this.endedOn != null) {
			throw new IllegalStateException("This record has already been ended");
		}
		if (endedOn.isBefore(fromDate)) {
			throw new IllegalArgumentException("End date cannot be before the start date " + fromDate);
		}
		this.endedOn = endedOn;
	}
}
