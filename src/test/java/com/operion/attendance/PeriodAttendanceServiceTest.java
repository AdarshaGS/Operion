package com.operion.attendance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Set;

import com.operion.academic.AcademicService;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.academic.TeacherAssignmentType;
import com.operion.attendance.PeriodAttendanceService.Caller;
import com.operion.attendance.PeriodAttendanceService.MarkEntry;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.calendar.WorkingDayService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.configuration.GlobalConfigurationRepository;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.Student;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentRepository;
import com.operion.timetable.Period;
import com.operion.timetable.TimetableEntry;
import com.operion.timetable.TimetableEntryRepository;
import com.operion.timetable.TimetablePublicationRepository;
import com.operion.timetable.TimetableService;
import com.operion.timetable.TimetableSubstitution;
import com.operion.timetable.TimetableSubstitutionRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Period-wise attendance: opt-in mode, lazy register from the timetable, teacher/substitute gate, locking, subject %. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, TimetableService.class, WorkingDayService.class, AcademicService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PeriodAttendanceServiceTest {

	// 2025-06-02 is a Monday inside the 2025-2026 year; 2025-06-09 is the next Monday.
	private static final LocalDate MONDAY = LocalDate.of(2025, 6, 2);
	private static final LocalDate NEXT_MONDAY = LocalDate.of(2025, 6, 9);

	@Autowired private TimetableService timetableService;
	@Autowired private AcademicService academicService;
	@Autowired private WorkingDayService workingDayService;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private SubjectRepository subjectRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private StudentRepository studentRepository;
	@Autowired private StudentEnrollmentRepository enrollmentRepository;
	@Autowired private TimetableEntryRepository entryRepository;
	@Autowired private TimetableSubstitutionRepository substitutionRepository;
	@Autowired private TimetablePublicationRepository publicationRepository;
	@Autowired private PeriodAttendanceRegisterRepository registerRepository;
	@Autowired private StudentPeriodAttendanceRepository markRepository;
	@Autowired private StudentAttendanceRepository studentAttendanceRepository;
	@Autowired private OrganisationMembershipRepository membershipRepository;
	@Autowired private GlobalConfigurationRepository configurationRepository;
	@Autowired private AuditLogRepository auditLogRepository;

	private PeriodAttendanceService service;
	private GlobalConfigurationService configurationService;
	private Section section;
	private Subject maths;
	private Subject science;
	private Person asha;
	private Person bala;
	private Person chitra;
	private Period period1;
	private Period period2;
	private StudentEnrollment first;
	private StudentEnrollment second;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository
				.save(new Organisation("Test School", "Test School Trust", "period-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		AcademicYear year = academicYearRepository
				.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade, null));
		section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		maths = subjectRepository.save(new Subject("Maths", "MATH"));
		science = subjectRepository.save(new Subject("Science", "SCI"));
		asha = teacher("Asha", "Rao");
		bala = teacher("Bala", "Iyer");
		chitra = teacher("Chitra", "Das");
		LocalDate start = LocalDate.of(2025, 6, 1);
		academicService.assignTeacher(section, maths, asha, TeacherAssignmentType.SUBJECT, start);
		academicService.assignTeacher(section, science, bala, TeacherAssignmentType.SUBJECT, start);
		period1 = timetableService.createPeriod(1, "Period 1", LocalTime.of(9, 0), LocalTime.of(9, 45), false);
		period2 = timetableService.createPeriod(2, "Period 2", LocalTime.of(9, 45), LocalTime.of(10, 30), false);
		first = enrol("Meera", "Nair", 1, year);
		second = enrol("Ravi", "Kumar", 2, year);

		configurationService = new GlobalConfigurationService(configurationRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()));
		service = new PeriodAttendanceService(configurationService, registerRepository, markRepository, entryRepository,
				substitutionRepository, publicationRepository, enrollmentRepository, membershipRepository, null,
				workingDayService, new AuditLogService(auditLogRepository, new ObjectMapper()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Person teacher(String firstName, String lastName) {
		Person person = personRepository.save(new Person(firstName, lastName));
		Designation designation = designationRepository.findAll().stream().findFirst()
				.orElseGet(() -> designationRepository.save(new Designation("Teacher")));
		staffProfileRepository.save(new StaffProfile(person, null, "EMP-" + person.getId(), designation, null,
				LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		return person;
	}

	private StudentEnrollment enrol(String firstName, String lastName, int roll, AcademicYear year) {
		Person person = personRepository.save(new Person(firstName, lastName));
		Student student = studentRepository.save(new Student(person, "STU-" + person.getId(), "ADM-" + person.getId(),
				LocalDate.of(2025, 5, 1), null, null, null, null, null, null, "Indian", null, null, null, null, null));
		return enrollmentRepository.save(new StudentEnrollment(student, year, section, roll, LocalDate.of(2025, 6, 1)));
	}

	private void enable() {
		configurationService.update("PERIOD_ATTENDANCE_ENABLED", "true");
	}

	/** Maths (Asha) period 1 and Science (Bala) period 2 on Monday, published. */
	private void publishTimetable() {
		timetableService.setEntry(section, maths, asha, DayOfWeek.MONDAY, period1);
		timetableService.setEntry(section, science, bala, DayOfWeek.MONDAY, period2);
		timetableService.publish(section);
	}

	private Caller teacherCaller(Person person) {
		return new Caller(1L, Set.of(person.getId()), false);
	}

	private Caller anySection() {
		return new Caller(2L, Set.of(), true);
	}

	private List<MarkEntry> marks(AttendanceStatus a, AttendanceStatus b) {
		return List.of(new MarkEntry(first.getId(), a, null), new MarkEntry(second.getId(), b, null));
	}

	@Test
	void everythingIs400WhileTheModeIsOff() {
		publishTimetable();
		assertThat(service.isEnabled()).isFalse();
		assertThatThrownBy(() -> service.daySlots(section, MONDAY)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.saveDraft(section, MONDAY, period1.getId(), marks(AttendanceStatus.PRESENT, AttendanceStatus.PRESENT),
				teacherCaller(asha))).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void registerIsCreatedFromTheTimetableEntryAndSubmitWritesAnAuditRow() {
		enable();
		publishTimetable();
		assertThat(service.daySlots(section, MONDAY)).hasSize(2).allSatisfy(slot -> assertThat(slot.register()).isNull());

		service.saveDraft(section, MONDAY, period1.getId(), marks(AttendanceStatus.PRESENT, AttendanceStatus.ABSENT), teacherCaller(asha));
		var registers = registerRepository.findBySectionIdAndAttendanceDate(section.getId(), MONDAY);
		assertThat(registers).hasSize(1);
		assertThat(registers.get(0).getSubject().getId()).isEqualTo(maths.getId());
		assertThat(registers.get(0).getStatus()).isEqualTo(PeriodRegisterStatus.DRAFT);

		service.submit(section, MONDAY, period1.getId(), teacherCaller(asha));
		assertThat(registerRepository.findById(registers.get(0).getId()).orElseThrow().getStatus()).isEqualTo(PeriodRegisterStatus.SUBMITTED);
		assertThat(auditLogRepository.findAll()).anyMatch(a -> "PeriodAttendanceRegister".equals(a.getEntityType()) && "SUBMITTED".equals(a.getAction()));
		// the daily register is untouched
		assertThat(studentAttendanceRepository.findBySectionIdAndAttendanceDate(section.getId(), MONDAY)).isEmpty();
	}

	@Test
	void noEntryOrBreakPeriodIs400() {
		enable();
		publishTimetable();
		Period breakSlot = timetableService.createPeriod(3, "Lunch", LocalTime.of(10, 30), LocalTime.of(11, 0), true);
		timetableService.setEntry(section, maths, asha, DayOfWeek.TUESDAY, period1);
		assertThatThrownBy(() -> service.load(section, LocalDate.of(2025, 6, 3), period2.getId(), anySection()))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.load(section, MONDAY, breakSlot.getId(), anySection()))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aNonTeacherWithoutAnySectionRightIsRejectedButAnySectionHolderIsNot() {
		enable();
		publishTimetable();
		var m = marks(AttendanceStatus.PRESENT, AttendanceStatus.PRESENT);
		assertThatThrownBy(() -> service.saveDraft(section, MONDAY, period1.getId(), m, teacherCaller(bala)))
				.isInstanceOf(AuthorizationDeniedException.class);
		service.saveDraft(section, MONDAY, period1.getId(), m, anySection());
		assertThat(markRepository.findAll()).hasSize(2);
	}

	@Test
	void aSubstituteMayMarkOnThatDateOnly() {
		enable();
		publishTimetable();
		TimetableEntry entry = entryRepository.findBySectionIdAndDayOfWeekAndPeriodId(section.getId(), DayOfWeek.MONDAY, period1.getId()).orElseThrow();
		substitutionRepository.save(new TimetableSubstitution(entry, MONDAY, asha, chitra, "leave"));
		var m = marks(AttendanceStatus.PRESENT, AttendanceStatus.PRESENT);

		service.saveDraft(section, MONDAY, period1.getId(), m, teacherCaller(chitra));
		assertThatThrownBy(() -> service.saveDraft(section, NEXT_MONDAY, period1.getId(), m, teacherCaller(chitra)))
				.isInstanceOf(AuthorizationDeniedException.class);
		// on the substitution date the absent teacher no longer takes it; elsewhere she still does
		assertThatThrownBy(() -> service.load(section, MONDAY, period1.getId(), teacherCaller(asha)))
				.isInstanceOf(AuthorizationDeniedException.class);
		service.load(section, NEXT_MONDAY, period1.getId(), teacherCaller(asha));
		assertThat(service.myPeriods(MONDAY, teacherCaller(chitra))).hasSize(1);
	}

	@Test
	void aSubmittedRegisterCannotBeEditedOrResubmittedAndSubmitNeedsEveryStudentMarked() {
		enable();
		publishTimetable();
		service.saveDraft(section, MONDAY, period1.getId(), List.of(new MarkEntry(first.getId(), AttendanceStatus.PRESENT, null)), teacherCaller(asha));
		assertThatThrownBy(() -> service.submit(section, MONDAY, period1.getId(), teacherCaller(asha)))
				.isInstanceOf(InvalidRequestException.class);
		service.saveDraft(section, MONDAY, period1.getId(), List.of(new MarkEntry(second.getId(), AttendanceStatus.ABSENT, null)), teacherCaller(asha));
		service.submit(section, MONDAY, period1.getId(), teacherCaller(asha));

		assertThatThrownBy(() -> service.saveDraft(section, MONDAY, period1.getId(), marks(AttendanceStatus.ABSENT, AttendanceStatus.ABSENT), teacherCaller(asha)))
				.isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> service.submit(section, MONDAY, period1.getId(), teacherCaller(asha)))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void savingTwiceReusesTheSingleRegisterAndMarkRows() {
		enable();
		publishTimetable();
		service.saveDraft(section, MONDAY, period1.getId(), marks(AttendanceStatus.PRESENT, AttendanceStatus.PRESENT), teacherCaller(asha));
		service.saveDraft(section, MONDAY, period1.getId(), marks(AttendanceStatus.ABSENT, AttendanceStatus.PRESENT), teacherCaller(asha));
		assertThat(registerRepository.findBySectionIdAndAttendanceDate(section.getId(), MONDAY)).hasSize(1);
		assertThat(markRepository.findAll()).hasSize(2).anyMatch(r -> r.getStatus() == AttendanceStatus.ABSENT);
	}

	@Test
	void subjectPercentageIsComputedFromSubmittedPeriodsOnly() {
		enable();
		publishTimetable();
		// two submitted Maths periods (two Mondays) + one draft Maths period that must be ignored
		for (LocalDate date : List.of(MONDAY, NEXT_MONDAY)) {
			AttendanceStatus secondStatus = date.equals(MONDAY) ? AttendanceStatus.PRESENT : AttendanceStatus.ABSENT;
			service.saveDraft(section, date, period1.getId(), marks(AttendanceStatus.PRESENT, secondStatus), teacherCaller(asha));
			service.submit(section, date, period1.getId(), teacherCaller(asha));
		}
		service.saveDraft(section, LocalDate.of(2025, 6, 16), period1.getId(), marks(AttendanceStatus.ABSENT, AttendanceStatus.ABSENT), teacherCaller(asha));

		var rows = service.subjectPercentages(section, MONDAY, LocalDate.of(2025, 6, 30));
		assertThat(rows).hasSize(2);
		var firstRow = rows.stream().filter(r -> r.enrollment().getId().equals(first.getId())).findFirst().orElseThrow();
		var secondRow = rows.stream().filter(r -> r.enrollment().getId().equals(second.getId())).findFirst().orElseThrow();
		assertThat(firstRow.total()).isEqualTo(2);
		assertThat(firstRow.percentage()).isEqualTo(100.0);
		assertThat(secondRow.present()).isEqualTo(1);
		assertThat(secondRow.percentage()).isEqualTo(50.0);
		assertThat(secondRow.subjectName()).isEqualTo("Maths");
	}
}
