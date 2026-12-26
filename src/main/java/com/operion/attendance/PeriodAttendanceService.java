package com.operion.attendance;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.academic.Section;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.PermissionChecker;
import com.operion.audit.AuditLogService;
import com.operion.calendar.NonWorkingDay;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.configuration.GlobalConfigKey;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.identity.Person;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearGuard;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.timetable.TimetableEntry;
import com.operion.timetable.TimetableEntryRepository;
import com.operion.timetable.TimetablePublicationRepository;
import com.operion.timetable.TimetableSubstitution;
import com.operion.timetable.TimetableSubstitutionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Period-wise attendance, kept alongside the daily register (which stays authoritative and is never derived from
 * these). Everything here requires the PERIOD_ATTENDANCE_ENABLED setting. A register is created lazily from the
 * published timetable entry for the section + weekday + period; the entry's teacher (or that date's substitute) or a
 * holder of ATTENDANCE_MARK_ANY_SECTION may mark it. Submitted registers are final (period corrections are not in v1).
 */
@Service
public class PeriodAttendanceService {

	/** Who is calling: their staff person ids and whether they may mark any section. */
	public record Caller(Long userId, Set<Long> personIds, boolean anySection) {
	}

	/** One timetable period of a section on a date, with its register state and who takes it that day. */
	public record Slot(TimetableEntry entry, Person teacher, boolean substituted, PeriodAttendanceRegister register) {
	}

	public record RosterMark(StudentEnrollment enrollment, AttendanceStatus status, String remark) {
	}

	public record MarkEntry(Long studentEnrollmentId, AttendanceStatus status, String remark) {
	}

	/** The register (null until first save) plus the whole roster; mark is null where nothing is saved yet. */
	public record Roster(Slot slot, List<RosterMark> students) {
	}

	public record SubjectPercentage(StudentEnrollment enrollment, Long subjectId, String subjectName, int total, int present,
			double percentage) {
	}

	private final GlobalConfigurationService configurationService;
	private final PeriodAttendanceRegisterRepository registerRepository;
	private final StudentPeriodAttendanceRepository markRepository;
	private final TimetableEntryRepository entryRepository;
	private final TimetableSubstitutionRepository substitutionRepository;
	private final TimetablePublicationRepository publicationRepository;
	private final StudentEnrollmentRepository enrollmentRepository;
	private final OrganisationMembershipRepository membershipRepository;
	private final PermissionChecker permissionChecker;
	private final WorkingDayService workingDayService;
	private final AuditLogService auditLogService;

	public PeriodAttendanceService(GlobalConfigurationService configurationService,
			PeriodAttendanceRegisterRepository registerRepository, StudentPeriodAttendanceRepository markRepository,
			TimetableEntryRepository entryRepository, TimetableSubstitutionRepository substitutionRepository,
			TimetablePublicationRepository publicationRepository, StudentEnrollmentRepository enrollmentRepository,
			OrganisationMembershipRepository membershipRepository, PermissionChecker permissionChecker,
			WorkingDayService workingDayService, AuditLogService auditLogService) {
		this.configurationService = configurationService;
		this.registerRepository = registerRepository;
		this.markRepository = markRepository;
		this.entryRepository = entryRepository;
		this.substitutionRepository = substitutionRepository;
		this.publicationRepository = publicationRepository;
		this.enrollmentRepository = enrollmentRepository;
		this.membershipRepository = membershipRepository;
		this.permissionChecker = permissionChecker;
		this.workingDayService = workingDayService;
		this.auditLogService = auditLogService;
	}

	public boolean isEnabled() {
		return configurationService.isEnabled(GlobalConfigKey.PERIOD_ATTENDANCE_ENABLED);
	}

	public Caller callerFor(Long userId) {
		Set<Long> personIds = membershipRepository.findByUserId(userId).stream()
				.filter(m -> m.getStatus() == MembershipStatus.ACTIVE)
				.map(m -> m.getPerson().getId())
				.collect(Collectors.toSet());
		boolean any = permissionChecker.holdsAny(userId, Set.of(AttendanceAccessService.MARK_ANY_SECTION));
		return new Caller(userId, personIds, any);
	}

	/** The day's teaching periods of the section (empty when its timetable is not published). */
	@Transactional(readOnly = true)
	public List<Slot> daySlots(Section section, LocalDate date) {
		requireEnabled();
		return slotsOf(section, date);
	}

	/** The caller's own teaching periods on the date, substitutions included, across all published sections. */
	@Transactional(readOnly = true)
	public List<Slot> myPeriods(LocalDate date, Caller caller) {
		requireEnabled();
		Map<Long, TimetableSubstitution> substitutions = substitutionsOn(date);
		Map<Long, Section> sections = new LinkedHashMap<>();
		for (Long personId : caller.personIds()) {
			entryRepository.findByTeacherPersonId(personId).forEach(e -> sections.put(e.getSection().getId(), e.getSection()));
		}
		substitutions.values().stream().filter(s -> caller.personIds().contains(s.getSubstituteTeacher().getId()))
				.forEach(s -> sections.put(s.getEntry().getSection().getId(), s.getEntry().getSection()));
		List<Slot> mine = new ArrayList<>();
		for (Section section : sections.values()) {
			slotsOf(section, date).stream().filter(slot -> caller.personIds().contains(slot.teacher().getId())).forEach(mine::add);
		}
		mine.sort(Comparator.comparingInt((Slot s) -> s.entry().getPeriod().getOrdinal()).thenComparing(s -> s.entry().getSection().getId()));
		return mine;
	}

	@Transactional(readOnly = true)
	public Roster load(Section section, LocalDate date, Long periodId, Caller caller) {
		requireEnabled();
		TimetableEntry entry = resolveEntry(section, date, periodId);
		requireCanMark(entry, date, caller);
		PeriodAttendanceRegister register = registerRepository
				.findBySectionIdAndAttendanceDateAndPeriodId(section.getId(), date, periodId).orElse(null);
		return roster(entry, date, register);
	}

	@Transactional
	public Roster saveDraft(Section section, LocalDate date, Long periodId, List<MarkEntry> marks, Caller caller) {
		requireEnabled();
		requireMarkableDay(section, date);
		TimetableEntry entry = resolveEntry(section, date, periodId);
		requireCanMark(entry, date, caller);
		PeriodAttendanceRegister register = registerRepository
				.findBySectionIdAndAttendanceDateAndPeriodId(section.getId(), date, periodId)
				.orElseGet(() -> registerRepository.save(new PeriodAttendanceRegister(entry, date)));
		if (register.getStatus() == PeriodRegisterStatus.SUBMITTED) {
			throw new IllegalStateException("This period's attendance is already submitted and cannot be edited");
		}
		Map<Long, StudentEnrollment> roster = rosterOf(section);
		Map<Long, StudentPeriodAttendance> existing = markRepository.findByRegisterId(register.getId()).stream()
				.collect(Collectors.toMap(m -> m.getStudentEnrollment().getId(), m -> m));
		for (MarkEntry mark : marks) {
			StudentEnrollment enrollment = roster.get(mark.studentEnrollmentId());
			if (enrollment == null) {
				throw new InvalidRequestException(
						"Student enrollment " + mark.studentEnrollmentId() + " is not on the roll of section " + section.getId());
			}
			StudentPeriodAttendance row = existing.get(enrollment.getId());
			if (row == null) {
				markRepository.save(new StudentPeriodAttendance(register, enrollment, mark.status(), mark.remark()));
			}
			else {
				row.change(mark.status(), mark.remark());
				markRepository.save(row);
			}
		}
		register.markedBy(caller.personIds().stream().findFirst().orElse(null));
		registerRepository.save(register);
		return roster(entry, date, register);
	}

	@Transactional
	public Roster submit(Section section, LocalDate date, Long periodId, Caller caller) {
		requireEnabled();
		TimetableEntry entry = resolveEntry(section, date, periodId);
		requireCanMark(entry, date, caller);
		PeriodAttendanceRegister register = registerRepository
				.findBySectionIdAndAttendanceDateAndPeriodId(section.getId(), date, periodId)
				.orElseThrow(() -> new InvalidRequestException("Mark the period before submitting it"));
		AcademicYearGuard.requireOpen(register.getAcademicYear(), "submitting period attendance");
		Set<Long> marked = markRepository.findByRegisterId(register.getId()).stream()
				.map(m -> m.getStudentEnrollment().getId()).collect(Collectors.toSet());
		long missing = rosterOf(section).keySet().stream().filter(id -> !marked.contains(id)).count();
		if (missing > 0) {
			throw new InvalidRequestException(missing + " student(s) have no mark yet; mark every student before submitting");
		}
		register.submit();
		registerRepository.save(register);
		auditLogService.record("PeriodAttendanceRegister", register.getId(), "SUBMITTED", null, null);
		return roster(entry, date, register);
	}

	/** Per student x subject: share of submitted periods the student was PRESENT or LATE. */
	@Transactional(readOnly = true)
	public List<SubjectPercentage> subjectPercentages(Section section, LocalDate from, LocalDate to) {
		requireEnabled();
		if (to.isBefore(from)) {
			throw new InvalidRequestException("'to' must not be before 'from'");
		}
		List<PeriodAttendanceRegister> registers = registerRepository
				.findBySectionIdAndAttendanceDateBetweenAndStatus(section.getId(), from, to, PeriodRegisterStatus.SUBMITTED);
		if (registers.isEmpty()) {
			return List.of();
		}
		Map<Long, PeriodAttendanceRegister> byId = registers.stream().collect(Collectors.toMap(PeriodAttendanceRegister::getId, r -> r));
		record Key(Long enrollmentId, Long subjectId) {
		}
		Map<Key, int[]> counts = new LinkedHashMap<>();
		Map<Long, StudentEnrollment> enrollments = new HashMap<>();
		Map<Long, String> subjectNames = new HashMap<>();
		for (StudentPeriodAttendance mark : markRepository.findByRegisterIdIn(byId.keySet())) {
			PeriodAttendanceRegister register = byId.get(mark.getRegister().getId());
			Key key = new Key(mark.getStudentEnrollment().getId(), register.getSubject().getId());
			int[] c = counts.computeIfAbsent(key, k -> new int[2]);
			c[0]++;
			if (mark.getStatus() == AttendanceStatus.PRESENT || mark.getStatus() == AttendanceStatus.LATE) {
				c[1]++;
			}
			enrollments.put(key.enrollmentId(), mark.getStudentEnrollment());
			subjectNames.put(key.subjectId(), register.getSubject().getName());
		}
		return counts.entrySet().stream()
				.map(e -> new SubjectPercentage(enrollments.get(e.getKey().enrollmentId()), e.getKey().subjectId(),
						subjectNames.get(e.getKey().subjectId()), e.getValue()[0], e.getValue()[1],
						Math.round(1000.0 * e.getValue()[1] / e.getValue()[0]) / 10.0))
				.sorted(Comparator.comparing((SubjectPercentage p) -> p.enrollment().getRollNumber(), Comparator.nullsLast(Comparator.naturalOrder()))
						.thenComparing(p -> p.enrollment().getId()).thenComparing(SubjectPercentage::subjectName))
				.toList();
	}

	private void requireEnabled() {
		if (!isEnabled()) {
			throw new InvalidRequestException("Period-wise attendance is not turned on for this organisation");
		}
	}

	private List<Slot> slotsOf(Section section, LocalDate date) {
		if (publicationRepository.findBySectionId(section.getId()).isEmpty()) {
			return List.of();
		}
		Map<Long, TimetableSubstitution> substitutions = substitutionsOn(date);
		Map<Long, PeriodAttendanceRegister> registers = registerRepository
				.findBySectionIdAndAttendanceDate(section.getId(), date).stream()
				.collect(Collectors.toMap(r -> r.getPeriod().getId(), r -> r));
		return entryRepository.findBySectionId(section.getId()).stream()
				.filter(e -> e.getDayOfWeek() == date.getDayOfWeek() && e.getPeriod().isTeaching())
				.filter(e -> !date.isBefore(e.getAcademicYear().getStartDate()) && !date.isAfter(e.getAcademicYear().getEndDate()))
				.sorted(Comparator.comparingInt(e -> e.getPeriod().getOrdinal()))
				.map(e -> {
					TimetableSubstitution sub = substitutions.get(e.getId());
					return new Slot(e, sub == null ? e.getTeacherPerson() : sub.getSubstituteTeacher(), sub != null,
							registers.get(e.getPeriod().getId()));
				})
				.toList();
	}

	private Map<Long, TimetableSubstitution> substitutionsOn(LocalDate date) {
		return substitutionRepository.findByOrganisationIdAndDate(TenantContext.getOrganisationId(), date).stream()
				.collect(Collectors.toMap(s -> s.getEntry().getId(), s -> s, (a, b) -> a));
	}

	private TimetableEntry resolveEntry(Section section, LocalDate date, Long periodId) {
		if (publicationRepository.findBySectionId(section.getId()).isEmpty()) {
			throw new InvalidRequestException("The timetable of this section is not published");
		}
		TimetableEntry entry = entryRepository
				.findBySectionIdAndDayOfWeekAndPeriodId(section.getId(), date.getDayOfWeek(), periodId)
				.orElseThrow(() -> new InvalidRequestException(
						"The timetable has no class for this section in that period on " + date.getDayOfWeek()));
		if (!entry.getPeriod().isTeaching()) {
			throw new InvalidRequestException("That period is a break; attendance is not taken");
		}
		return entry;
	}

	private void requireCanMark(TimetableEntry entry, LocalDate date, Caller caller) {
		if (caller.anySection()) {
			return;
		}
		TimetableSubstitution sub = substitutionRepository.findByEntryIdAndDate(entry.getId(), date).orElse(null);
		Long teacherId = sub == null ? entry.getTeacherPerson().getId() : sub.getSubstituteTeacher().getId();
		if (!caller.personIds().contains(teacherId)) {
			throw new AuthorizationDeniedException("Only the teacher taking this period (or a holder of "
					+ AttendanceAccessService.MARK_ANY_SECTION + ") can mark its attendance");
		}
	}

	private void requireMarkableDay(Section section, LocalDate date) {
		AcademicYear year = section.getSchoolClass().getAcademicYear();
		if (date.isBefore(year.getStartDate()) || date.isAfter(year.getEndDate())) {
			throw new InvalidRequestException("Attendance date " + date + " is outside the academic year " + year.getName());
		}
		if (date.isAfter(workingDayService.today())) {
			throw new IllegalStateException("Attendance cannot be marked for a future date (" + date + ")");
		}
		NonWorkingDay off = workingDayService.nonWorkingDays(date, date, section.getSchoolClass().getCampus().getId()).get(date);
		if (off != null) {
			throw new IllegalStateException("Attendance cannot be marked on " + date + ": "
					+ (off.kind() == NonWorkingDay.Kind.HOLIDAY ? "it is a holiday (" + off.label() + ")" : "it is a weekly off"));
		}
	}

	private Map<Long, StudentEnrollment> rosterOf(Section section) {
		return enrollmentRepository.findBySectionIdAndCurrentTrue(section.getId()).stream()
				.sorted(Comparator.comparing(StudentEnrollment::getRollNumber, Comparator.nullsLast(Comparator.naturalOrder()))
						.thenComparing(StudentEnrollment::getId))
				.collect(Collectors.toMap(StudentEnrollment::getId, e -> e, (a, b) -> a, LinkedHashMap::new));
	}

	private Roster roster(TimetableEntry entry, LocalDate date, PeriodAttendanceRegister register) {
		Slot slot = slotsOf(entry.getSection(), date).stream()
				.filter(s -> s.entry().getId().equals(entry.getId())).findFirst()
				.orElse(new Slot(entry, entry.getTeacherPerson(), false, register));
		slot = new Slot(slot.entry(), slot.teacher(), slot.substituted(), register);
		Map<Long, StudentPeriodAttendance> marks = register == null ? Map.of()
				: markRepository.findByRegisterId(register.getId()).stream()
						.collect(Collectors.toMap(m -> m.getStudentEnrollment().getId(), m -> m));
		List<RosterMark> students = rosterOf(entry.getSection()).values().stream().map(e -> {
			StudentPeriodAttendance m = marks.get(e.getId());
			return new RosterMark(e, m == null ? null : m.getStatus(), m == null ? null : m.getRemark());
		}).toList();
		return new Roster(slot, students);
	}
}
