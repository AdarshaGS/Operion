package com.operion.attendance.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.attendance.PeriodAttendanceService;
import com.operion.attendance.PeriodAttendanceService.Roster;
import com.operion.attendance.PeriodAttendanceService.Slot;
import com.operion.attendance.PeriodAttendanceService.SubjectPercentage;
import com.operion.identity.Person;
import com.operion.student.StudentEnrollment;

/** Response shapes for period-wise attendance. */
public final class PeriodAttendanceResponses {

	private PeriodAttendanceResponses() {
	}

	public record Mode(boolean enabled) {
	}

	/** One timetable period; registerStatus is NOT_STARTED, DRAFT or SUBMITTED. */
	public record PeriodSlot(Long sectionId, String sectionLabel, LocalDate date, Long periodId, int ordinal, String periodLabel,
			String startTime, String endTime, Long subjectId, String subjectName, Long teacherPersonId, String teacherName,
			boolean substituted, Long registerId, String registerStatus) {

		public static PeriodSlot of(Slot slot, LocalDate date) {
			var e = slot.entry();
			var section = e.getSection();
			return new PeriodSlot(section.getId(), section.getSchoolClass().getGradeLevel().getName() + " " + section.getName(), date,
					e.getPeriod().getId(), e.getPeriod().getOrdinal(), e.getPeriod().getLabel(),
					String.valueOf(e.getPeriod().getStartTime()), String.valueOf(e.getPeriod().getEndTime()),
					e.getSubject().getId(), e.getSubject().getName(), slot.teacher().getId(), name(slot.teacher()), slot.substituted(),
					slot.register() == null ? null : slot.register().getId(),
					slot.register() == null ? "NOT_STARTED" : slot.register().getStatus().name());
		}
	}

	public record RosterEntry(Long studentEnrollmentId, Long studentId, Integer rollNumber, String studentName, String status,
			String remark) {
	}

	public record PeriodRoster(PeriodSlot period, List<RosterEntry> students) {

		public static PeriodRoster of(Roster roster, LocalDate date) {
			return new PeriodRoster(PeriodSlot.of(roster.slot(), date), roster.students().stream()
					.map(m -> new RosterEntry(m.enrollment().getId(), m.enrollment().getStudent().getId(), m.enrollment().getRollNumber(),
							name(m.enrollment()), m.status() == null ? null : m.status().name(), m.remark()))
					.toList());
		}
	}

	public record SubjectPercentageRow(Long studentEnrollmentId, Integer rollNumber, String studentName, Long subjectId,
			String subjectName, int totalPeriods, int presentPeriods, double percentage) {

		public static SubjectPercentageRow of(SubjectPercentage p) {
			return new SubjectPercentageRow(p.enrollment().getId(), p.enrollment().getRollNumber(), name(p.enrollment()),
					p.subjectId(), p.subjectName(), p.total(), p.present(), p.percentage());
		}
	}

	public record PeriodMark(Long studentEnrollmentId, String status, String remark) {
	}

	public record SavePeriodMarksRequest(@jakarta.validation.constraints.NotNull List<PeriodMark> marks) {
	}

	private static String name(Person person) {
		return (person.getFirstName() + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
	}

	private static String name(StudentEnrollment enrollment) {
		return name(enrollment.getStudent().getPerson());
	}

	public static PeriodAttendanceService.MarkEntry toEntry(PeriodMark mark) {
		return new PeriodAttendanceService.MarkEntry(mark.studentEnrollmentId(),
				com.operion.common.EnumParam.parse(com.operion.attendance.AttendanceStatus.class, mark.status()), mark.remark());
	}
}
