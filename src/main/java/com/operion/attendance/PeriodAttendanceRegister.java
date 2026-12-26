package com.operion.attendance;

import java.time.Instant;
import java.time.LocalDate;

import com.operion.academic.Section;
import com.operion.academic.Subject;
import com.operion.common.TenantScopedEntity;
import com.operion.organisation.AcademicYear;
import com.operion.timetable.Period;
import com.operion.timetable.TimetableEntry;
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

/** One period's attendance header for a section on a date (DRAFT -> SUBMITTED; submitted is final in v1). */
@Getter
@Entity
@Table(name = "period_attendance_registers")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PeriodAttendanceRegister extends TenantScopedEntity {

	@ManyToOne(optional = false)
	@JoinColumn(name = "academic_year_id")
	private AcademicYear academicYear;

	@ManyToOne(optional = false)
	@JoinColumn(name = "section_id")
	private Section section;

	@Column(name = "attendance_date", nullable = false)
	private LocalDate attendanceDate;

	@ManyToOne(optional = false)
	@JoinColumn(name = "timetable_entry_id")
	private TimetableEntry timetableEntry;

	@ManyToOne(optional = false)
	@JoinColumn(name = "period_id")
	private Period period;

	@ManyToOne(optional = false)
	@JoinColumn(name = "subject_id")
	private Subject subject;

	@Column(name = "marked_by_person_id")
	private Long markedByPersonId;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false, length = 20)
	private PeriodRegisterStatus status;

	@Column(name = "submitted_at")
	private Instant submittedAt;

	public PeriodAttendanceRegister(TimetableEntry entry, LocalDate attendanceDate) {
		this.academicYear = entry.getAcademicYear();
		this.section = entry.getSection();
		this.attendanceDate = attendanceDate;
		this.timetableEntry = entry;
		this.period = entry.getPeriod();
		this.subject = entry.getSubject();
		this.status = PeriodRegisterStatus.DRAFT;
	}

	public void markedBy(Long personId) {
		this.markedByPersonId = personId;
	}

	public void submit() {
		if (status != PeriodRegisterStatus.DRAFT) {
			throw new IllegalStateException("Period register " + getId() + " is already submitted");
		}
		this.status = PeriodRegisterStatus.SUBMITTED;
		this.submittedAt = Instant.now();
	}
}
