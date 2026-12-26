package com.operion.timetable;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.ClassSubject;
import com.operion.academic.ClassSubjectRepository;
import com.operion.academic.ClassSubjectStatus;
import com.operion.academic.Section;
import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.calendar.WorkingDayService;
import com.operion.hr.LeaveRequest;
import com.operion.hr.LeaveRequestRepository;
import com.operion.hr.LeaveRequestStatus;
import com.operion.identity.Person;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read-only audit of a year's timetable. TimetableService blocks a clash at the moment a slot is saved, but the data
 * behind a slot can change afterwards (teacher unassigned, unavailability added, limits lowered, room deactivated).
 * This applies the same rules to what is stored now. The year's slots, periods, assignments and rules are loaded once
 * and checked in memory; every repository read is tenant-scoped by the entities' tenant discriminator.
 */
@Service
public class TimetableConflictService {

	public enum Severity { ERROR, WARNING }

	public enum Type {
		TEACHER_DOUBLE_BOOKED, ROOM_DOUBLE_BOOKED, TEACHER_NOT_ASSIGNED, TEACHER_UNAVAILABLE, WORKLOAD_EXCEEDED_DAY,
		WORKLOAD_EXCEEDED_WEEK, QUOTA_EXCEEDED, QUOTA_SHORTFALL, MIN_GAP_VIOLATED, INACTIVE_ROOM, SUBSTITUTE_CLASH, WEEKLY_OFF
	}

	public record Conflict(Type type, Severity severity, Long sectionId, String sectionName, DayOfWeek dayOfWeek,
			Long periodId, String periodLabel, Long teacherId, String teacherName, Long roomId, String roomName,
			String subjectName, String message) {
	}

	private final TimetableEntryRepository entryRepository;
	private final PeriodRepository periodRepository;
	private final TimetableService timetableService;
	private final TeacherAssignmentRepository teacherAssignmentRepository;
	private final TeacherUnavailabilityRepository unavailabilityRepository;
	private final ClassSubjectRepository classSubjectRepository;
	private final TimetableSubstitutionRepository substitutionRepository;
	private final LeaveRequestRepository leaveRequestRepository;
	private final AcademicYearRepository academicYearRepository;
	private final WorkingDayService workingDayService;

	public TimetableConflictService(TimetableEntryRepository entryRepository, PeriodRepository periodRepository,
			TimetableService timetableService, TeacherAssignmentRepository teacherAssignmentRepository,
			TeacherUnavailabilityRepository unavailabilityRepository, ClassSubjectRepository classSubjectRepository,
			TimetableSubstitutionRepository substitutionRepository, LeaveRequestRepository leaveRequestRepository,
			AcademicYearRepository academicYearRepository, WorkingDayService workingDayService) {
		this.entryRepository = entryRepository;
		this.periodRepository = periodRepository;
		this.timetableService = timetableService;
		this.teacherAssignmentRepository = teacherAssignmentRepository;
		this.unavailabilityRepository = unavailabilityRepository;
		this.classSubjectRepository = classSubjectRepository;
		this.substitutionRepository = substitutionRepository;
		this.leaveRequestRepository = leaveRequestRepository;
		this.academicYearRepository = academicYearRepository;
		this.workingDayService = workingDayService;
	}

	/** Conflicts of the given year, or of the current year when null (empty when there is no current year). */
	@Transactional(readOnly = true)
	public List<Conflict> conflicts(Long academicYearId) {
		AcademicYear year = academicYearId != null ? academicYearRepository.findById(academicYearId)
				.orElseThrow(() -> new IllegalArgumentException("Academic year not found"))
				: academicYearRepository.findByCurrentTrue().orElse(null);
		if (year == null) {
			return List.of();
		}
		List<TimetableEntry> entries = entryRepository.findByAcademicYearId(year.getId());
		List<Conflict> out = new ArrayList<>();
		TimetableSettings settings = timetableService.settings();

		weeklyOffChecks(entries, out);
		teacherChecks(entries, settings, out);
		roomChecks(entries, out);
		assignmentChecks(entries, year, out);
		unavailabilityChecks(entries, out);
		quotaChecks(entries, out);
		gapChecks(entries, settings, out);
		substitutionChecks(year, entries, out);

		out.sort(Comparator.comparing(Conflict::severity).thenComparing(c -> c.type().ordinal())
				.thenComparing(c -> c.sectionName() == null ? "" : c.sectionName())
				.thenComparing(c -> c.dayOfWeek() == null ? 0 : c.dayOfWeek().getValue()));
		return out;
	}

	/** The weekly-off rule TimetableService.setEntry enforces: a slot on a day the organisation has no classes. */
	private void weeklyOffChecks(List<TimetableEntry> entries, List<Conflict> out) {
		for (TimetableEntry e : entries) {
			if (!workingDayService.isWeeklyWorkingDay(e.getDayOfWeek())) {
				out.add(of(Type.WEEKLY_OFF, Severity.ERROR, e, e.getDayOfWeek() + " is a weekly off but still holds "
						+ e.getSubject().getName() + " for " + sectionLabel(e.getSection())));
			}
		}
	}

	private void teacherChecks(List<TimetableEntry> entries, TimetableSettings settings, List<Conflict> out) {
		Map<Long, List<TimetableEntry>> byTeacher = entries.stream().collect(Collectors.groupingBy(e -> e.getTeacherPerson().getId()));
		for (List<TimetableEntry> slots : byTeacher.values()) {
			Person teacher = slots.get(0).getTeacherPerson();
			for (TimetableEntry slot : slots) {
				// Only the lower-id slot of a clashing pair reports it, so each clash is listed once.
				slots.stream().filter(o -> o.getId() > slot.getId() && o.getDayOfWeek() == slot.getDayOfWeek()
						&& TimetableService.overlaps(o.getPeriod(), slot.getPeriod()))
						.forEach(other -> out.add(of(Type.TEACHER_DOUBLE_BOOKED, Severity.ERROR, slot,
								name(teacher) + " is also booked on " + other.getDayOfWeek() + " " + other.getPeriod().getLabel()
										+ " (" + sectionLabel(other.getSection()) + ")")));
			}
			Integer perDay = settings.getMaxTeacherPeriodsPerDay();
			if (perDay != null) {
				Map<DayOfWeek, List<TimetableEntry>> byDay = slots.stream().collect(Collectors.groupingBy(TimetableEntry::getDayOfWeek));
				byDay.forEach((day, daySlots) -> {
					if (daySlots.size() > perDay) {
						out.add(teacherRow(Type.WORKLOAD_EXCEEDED_DAY, Severity.ERROR, teacher, day,
								name(teacher) + " has " + daySlots.size() + " periods on " + day + ", over the limit of " + perDay + " a day"));
					}
				});
			}
			Integer perWeek = settings.getMaxTeacherPeriodsPerWeek();
			if (perWeek != null && slots.size() > perWeek) {
				out.add(teacherRow(Type.WORKLOAD_EXCEEDED_WEEK, Severity.ERROR, teacher, null,
						name(teacher) + " has " + slots.size() + " periods a week, over the limit of " + perWeek));
			}
		}
	}

	private void roomChecks(List<TimetableEntry> entries, List<Conflict> out) {
		Map<Long, List<TimetableEntry>> byRoom = entries.stream().filter(e -> e.getRoom() != null)
				.collect(Collectors.groupingBy(e -> e.getRoom().getId()));
		for (List<TimetableEntry> slots : byRoom.values()) {
			for (TimetableEntry slot : slots) {
				if (!slot.getRoom().isActive()) {
					out.add(of(Type.INACTIVE_ROOM, Severity.ERROR, slot, "Room " + slot.getRoom().getName() + " is inactive but still holds this slot"));
				}
				slots.stream().filter(o -> o.getId() > slot.getId() && o.getDayOfWeek() == slot.getDayOfWeek()
						&& TimetableService.overlaps(o.getPeriod(), slot.getPeriod()))
						.forEach(other -> out.add(of(Type.ROOM_DOUBLE_BOOKED, Severity.ERROR, slot,
								"Room " + slot.getRoom().getName() + " is also booked on " + other.getDayOfWeek() + " "
										+ other.getPeriod().getLabel() + " (" + sectionLabel(other.getSection()) + ")")));
			}
		}
	}

	private void assignmentChecks(List<TimetableEntry> entries, AcademicYear year, List<Conflict> out) {
		Set<String> active = teacherAssignmentRepository.findByAcademicYearIdAndStatus(year.getId(), TeacherAssignmentStatus.ACTIVE).stream()
				.map(a -> key(a.getSection().getId(), a.getSubject().getId(), a.getTeacherPerson().getId())).collect(Collectors.toSet());
		for (TimetableEntry e : entries) {
			if (!active.contains(key(e.getSection().getId(), e.getSubject().getId(), e.getTeacherPerson().getId()))) {
				out.add(of(Type.TEACHER_NOT_ASSIGNED, Severity.ERROR, e, name(e.getTeacherPerson())
						+ " is no longer assigned to teach " + e.getSubject().getName() + " to this section"));
			}
		}
	}

	private static String key(Long sectionId, Long subjectId, Long personId) {
		return sectionId + ":" + subjectId + ":" + personId;
	}

	private void unavailabilityChecks(List<TimetableEntry> entries, List<Conflict> out) {
		Map<Long, List<TeacherUnavailability>> blocks = unavailabilityRepository.findAll().stream()
				.collect(Collectors.groupingBy(u -> u.getTeacherPerson().getId()));
		for (TimetableEntry e : entries) {
			blocks.getOrDefault(e.getTeacherPerson().getId(), List.of()).stream()
					.filter(b -> b.blocks(e.getDayOfWeek(), e.getPeriod())).findFirst()
					.ifPresent(b -> out.add(of(Type.TEACHER_UNAVAILABLE, Severity.ERROR, e, name(e.getTeacherPerson())
							+ " is marked unavailable on " + e.getDayOfWeek() + (b.getPeriod() == null ? "" : " " + b.getPeriod().getLabel())
							+ (b.getReason() == null ? "" : " (" + b.getReason() + ")"))));
		}
	}

	private void quotaChecks(List<TimetableEntry> entries, List<Conflict> out) {
		Map<Long, List<TimetableEntry>> bySection = entries.stream().collect(Collectors.groupingBy(e -> e.getSection().getId()));
		Map<Long, List<ClassSubject>> classSubjects = new HashMap<>();
		for (List<TimetableEntry> slots : bySection.values()) {
			Section section = slots.get(0).getSection();
			Long classId = section.getSchoolClass().getId();
			List<ClassSubject> subjects = classSubjects.computeIfAbsent(classId, classSubjectRepository::findBySchoolClassId);
			Map<Long, Long> placed = slots.stream().collect(Collectors.groupingBy(e -> e.getSubject().getId(), Collectors.counting()));
			for (ClassSubject cs : subjects) {
				Integer quota = cs.getWeeklyPeriods();
				if (cs.getStatus() != ClassSubjectStatus.ACTIVE || quota == null) {
					continue;
				}
				long count = placed.getOrDefault(cs.getSubject().getId(), 0L);
				if (count > quota) {
					out.add(sectionRow(Type.QUOTA_EXCEEDED, Severity.ERROR, section, cs.getSubject().getName(),
							cs.getSubject().getName() + " has " + count + " periods placed but a weekly quota of " + quota));
				} else if (count < quota) {
					out.add(sectionRow(Type.QUOTA_SHORTFALL, Severity.WARNING, section, cs.getSubject().getName(),
							cs.getSubject().getName() + " has " + count + " of " + quota + " weekly periods placed"));
				}
			}
		}
	}

	/** The same adjacency rule as TimetableService.requireMinimumGap, applied to every school day that has slots placed. */
	private void gapChecks(List<TimetableEntry> entries, TimetableSettings settings, List<Conflict> out) {
		int gap = settings.getGapMinutes();
		if (gap <= 0) {
			return;
		}
		Set<Long> usedPeriods = entries.stream().map(e -> e.getPeriod().getId()).collect(Collectors.toSet());
		Map<Long, List<Period>> byTemplate = new HashMap<>();
		for (Period p : periodRepository.findAll()) {
			byTemplate.computeIfAbsent(p.getTemplate() == null ? 0L : p.getTemplate().getId(), k -> new ArrayList<>()).add(p);
		}
		for (List<Period> day : byTemplate.values()) {
			day.sort(Comparator.comparing(Period::getStartTime));
			for (int i = 1; i < day.size(); i++) {
				Period earlier = day.get(i - 1);
				Period later = day.get(i);
				if (!earlier.isTeaching() || !later.isTeaching() || !usedPeriods.contains(later.getId())) {
					continue;
				}
				long actual = Duration.between(earlier.getEndTime(), later.getStartTime()).toMinutes();
				if (actual >= 0 && actual < gap) {
					out.add(new Conflict(Type.MIN_GAP_VIOLATED, Severity.WARNING, null, null, null, later.getId(), later.getLabel(),
							null, null, null, null, null, later.getLabel() + " starts " + actual + " minute" + (actual == 1 ? "" : "s")
									+ " after " + earlier.getLabel() + " ends; the minimum gap is " + gap));
				}
			}
		}
	}

	private void substitutionChecks(AcademicYear year, List<TimetableEntry> entries, List<Conflict> out) {
		LocalDate from = LocalDate.now();
		if (from.isBefore(year.getStartDate())) {
			from = year.getStartDate();
		}
		if (from.isAfter(year.getEndDate())) {
			return;
		}
		LocalDate to = year.getEndDate();
		List<TimetableSubstitution> subs = substitutionRepository.findByDateBetween(from, to);
		if (subs.isEmpty()) {
			return;
		}
		Map<Long, List<TimetableEntry>> own = entries.stream()
				.collect(Collectors.groupingBy(e -> e.getTeacherPerson().getId()));
		Set<String> covered = subs.stream().map(s -> s.getEntry().getId() + "@" + s.getDate()).collect(Collectors.toSet());
		Map<Long, List<LeaveRequest>> leaves = new HashMap<>();
		for (LeaveRequest leave : leaveRequestRepository.findByStatusAndStartDateLessThanEqualAndEndDateGreaterThanEqual(
				LeaveRequestStatus.APPROVED, to, from)) {
			leaves.computeIfAbsent(leave.getStaffProfile().getPerson().getId(), k -> new ArrayList<>()).add(leave);
		}
		for (TimetableSubstitution sub : subs) {
			TimetableEntry entry = sub.getEntry();
			Person substitute = sub.getSubstituteTeacher();
			if (!entry.getAcademicYear().getId().equals(year.getId())) {
				continue;
			}
			String problem = null;
			boolean teaching = own.getOrDefault(substitute.getId(), List.of()).stream()
					.anyMatch(o -> o.getDayOfWeek() == entry.getDayOfWeek() && TimetableService.overlaps(o.getPeriod(), entry.getPeriod())
							&& !covered.contains(o.getId() + "@" + sub.getDate()));
			boolean covering = subs.stream().anyMatch(o -> o != sub && sub.getId() != null && o.getId() != null && sub.getId() < o.getId() && o.getDate().equals(sub.getDate())
					&& o.getSubstituteTeacher().getId().equals(substitute.getId())
					&& TimetableService.overlaps(o.getEntry().getPeriod(), entry.getPeriod()));
			boolean onLeave = leaves.getOrDefault(substitute.getId(), List.of()).stream()
					.anyMatch(l -> !sub.getDate().isBefore(l.getStartDate()) && !sub.getDate().isAfter(l.getEndDate()));
			if (teaching) {
				problem = "is teaching their own class at that time";
			} else if (covering) {
				problem = "is covering another class at that time";
			} else if (onLeave) {
				problem = "is on approved leave";
			}
			if (problem != null) {
				out.add(new Conflict(Type.SUBSTITUTE_CLASH, Severity.ERROR, entry.getSection().getId(), sectionLabel(entry.getSection()),
						entry.getDayOfWeek(), entry.getPeriod().getId(), entry.getPeriod().getLabel(), substitute.getId(), name(substitute),
						entry.getRoom() == null ? null : entry.getRoom().getId(), entry.getRoom() == null ? null : entry.getRoom().getName(),
						entry.getSubject().getName(), "Cover on " + sub.getDate() + ": " + name(substitute) + " " + problem));
			}
		}
	}

	private static Conflict of(Type type, Severity severity, TimetableEntry e, String message) {
		Room room = e.getRoom();
		return new Conflict(type, severity, e.getSection().getId(), sectionLabel(e.getSection()), e.getDayOfWeek(), e.getPeriod().getId(),
				e.getPeriod().getLabel(), e.getTeacherPerson().getId(), name(e.getTeacherPerson()), room == null ? null : room.getId(),
				room == null ? null : room.getName(), e.getSubject().getName(), message);
	}

	private static Conflict teacherRow(Type type, Severity severity, Person teacher, DayOfWeek day, String message) {
		return new Conflict(type, severity, null, null, day, null, null, teacher.getId(), name(teacher), null, null, null, message);
	}

	private static Conflict sectionRow(Type type, Severity severity, Section section, String subjectName, String message) {
		return new Conflict(type, severity, section.getId(), sectionLabel(section), null, null, null, null, null, null, null, subjectName, message);
	}

	private static String sectionLabel(Section section) {
		return TimetableService.className(section) + " " + section.getName();
	}

	private static String name(Person person) {
		return person.getFirstName() + " " + person.getLastName();
	}
}
