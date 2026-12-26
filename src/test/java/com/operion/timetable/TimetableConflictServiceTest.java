package com.operion.timetable;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import com.operion.academic.AcademicService;
import com.operion.academic.ClassSubject;
import com.operion.academic.ClassSubjectRepository;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentType;
import com.operion.calendar.WorkingDayService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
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
import com.operion.timetable.TimetableConflictService.Conflict;
import com.operion.timetable.TimetableConflictService.Severity;
import com.operion.timetable.TimetableConflictService.Type;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The conflict report finds what the save-time rules would now reject, after the data behind a slot changed. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, TimetableService.class, TimetableConflictService.class, SubstitutionService.class,
		WorkingDayService.class, AcademicService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class TimetableConflictServiceTest {

	@Autowired private com.operion.organisation.OrganisationConfigurationRepository organisationConfigurationRepository;
	@Autowired private TimetableService timetableService;
	@Autowired private TimetableSubstitutionRepository substitutionRepository;
	@Autowired private TimetableConflictService conflictService;
	@Autowired private AcademicService academicService;
	@Autowired private SubstitutionService substitutionService;
	@Autowired private TimetableEntryRepository entryRepository;
	@Autowired private TimetableSettingsRepository settingsRepository;
	@Autowired private TeacherUnavailabilityRepository unavailabilityRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private SubjectRepository subjectRepository;
	@Autowired private ClassSubjectRepository classSubjectRepository;

	private AcademicYear year;
	private Section sectionA;
	private Section sectionB;
	private Subject maths;
	private Subject science;
	private Person asha;
	private Person bala;
	private TeacherAssignment ashaMathsA;
	private Period period1;
	private Period period2;

	@BeforeEach
	void setUp() {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", "tc-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		LocalDate today = LocalDate.now();
		year = academicYearRepository.save(new AcademicYear("Now", today.minusDays(60), today.plusDays(300)));
		year.markCurrent();
		year = academicYearRepository.save(year);
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade, null));
		sectionA = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		sectionB = sectionRepository.save(new Section(schoolClass, "B", 40, null));
		maths = subjectRepository.save(new Subject("Maths", "MATH"));
		science = subjectRepository.save(new Subject("Science", "SCI"));
		asha = teacher("Asha", "Rao");
		bala = teacher("Bala", "Iyer");
		LocalDate start = today.minusDays(60);
		ashaMathsA = academicService.assignTeacher(sectionA, maths, asha, TeacherAssignmentType.SUBJECT, start);
		academicService.assignTeacher(sectionB, maths, asha, TeacherAssignmentType.SUBJECT, start);
		academicService.assignTeacher(sectionA, science, bala, TeacherAssignmentType.SUBJECT, start);
		period1 = timetableService.createPeriod(1, "Period 1", LocalTime.of(9, 0), LocalTime.of(9, 45), false);
		period2 = timetableService.createPeriod(2, "Period 2", LocalTime.of(9, 45), LocalTime.of(10, 30), false);
		timetableService.setEntry(sectionA, maths, asha, DayOfWeek.MONDAY, period1);
		timetableService.setEntry(sectionA, science, bala, DayOfWeek.TUESDAY, period1);
	}

	private Person teacher(String first, String last) {
		Person person = personRepository.save(new Person(first, last));
		staffProfileRepository.save(new StaffProfile(person, null, "EMP-" + person.getId(),
				designationRepository.findAll().stream().findFirst().orElseGet(() -> designationRepository.save(new Designation("Teacher"))), null,
				LocalDate.now().minusDays(60), EmploymentType.PERMANENT));
		return person;
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private void saveSettings(int gap, Integer perDay, Integer perWeek) {
		TimetableSettings settings = settingsRepository.findByOrganisationId(TenantContext.getOrganisationId()).orElseGet(TimetableSettings::new);
		settings.setGapMinutes(gap);
		settings.setMaxTeacherPeriodsPerDay(perDay);
		settings.setMaxTeacherPeriodsPerWeek(perWeek);
		settingsRepository.save(settings);
	}

	private List<Type> types() {
		return conflictService.conflicts(null).stream().map(Conflict::type).toList();
	}

	@Test
	void aCleanTimetableHasNoConflicts() {
		assertThat(conflictService.conflicts(null)).isEmpty();
		assertThat(conflictService.conflicts(year.getId())).isEmpty();
	}

	@Test
	void aTeacherUnassignedFromTheSubjectAfterwardsIsReported() {
		academicService.endTeacherAssignment(ashaMathsA, LocalDate.now().minusDays(1));
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.TEACHER_NOT_ASSIGNED);
			assertThat(c.severity()).isEqualTo(Severity.ERROR);
			assertThat(c.sectionId()).isEqualTo(sectionA.getId());
			assertThat(c.teacherId()).isEqualTo(asha.getId());
			assertThat(c.subjectName()).isEqualTo("Maths");
			assertThat(c.periodLabel()).isEqualTo("Period 1");
		});
	}

	@Test
	void unavailabilityAddedLaterIsReported() {
		unavailabilityRepository.save(new TeacherUnavailability(asha, DayOfWeek.MONDAY, null, "clinic"));
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.TEACHER_UNAVAILABLE);
			assertThat(c.message()).contains("clinic");
		});
	}

	@Test
	void loweredWorkloadLimitsAreReportedPerDayAndPerWeek() {
		timetableService.setEntry(sectionA, maths, asha, DayOfWeek.MONDAY, period2);
		saveSettings(0, 1, 1);
		List<Type> types = types();
		assertThat(types).contains(Type.WORKLOAD_EXCEEDED_DAY, Type.WORKLOAD_EXCEEDED_WEEK);
		assertThat(conflictService.conflicts(null)).filteredOn(c -> c.type() == Type.WORKLOAD_EXCEEDED_DAY)
				.singleElement().satisfies(c -> assertThat(c.teacherId()).isEqualTo(asha.getId()));
	}

	@Test
	void aLoweredQuotaIsExceededAndAHigherOneIsAWarningShortfall() {
		timetableService.setEntry(sectionA, maths, asha, DayOfWeek.MONDAY, period2);
		ClassSubject cs = classSubjectRepository.save(new ClassSubject(sectionA.getSchoolClass(), maths));
		cs.updateWeeklyPeriods(1);
		classSubjectRepository.save(cs);
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.QUOTA_EXCEEDED);
			assertThat(c.severity()).isEqualTo(Severity.ERROR);
		});
		cs.updateWeeklyPeriods(5);
		classSubjectRepository.save(cs);
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.QUOTA_SHORTFALL);
			assertThat(c.severity()).isEqualTo(Severity.WARNING);
		});
	}

	@Test
	void aDeactivatedRoomStillHoldingASlotIsReported() {
		Room lab = timetableService.createRoom("Lab", "Lab", 30);
		timetableService.setEntry(sectionA, science, bala, DayOfWeek.WEDNESDAY, period1, lab);
		timetableService.updateRoom(lab, "Lab", "Lab", 30, false);
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.INACTIVE_ROOM);
			assertThat(c.roomName()).isEqualTo("Lab");
		});
	}

	@Test
	void doubleBookedTeachersAndRoomsAreReportedOncePerClash() {
		Room lab = timetableService.createRoom("Lab", "Lab", 30);
		timetableService.setEntry(sectionA, maths, asha, DayOfWeek.WEDNESDAY, period1, lab);
		// Written behind the rules, as stale data would be: same teacher and room, other section, same clock time.
		entryRepository.save(new TimetableEntry(year, sectionB, maths, asha, DayOfWeek.WEDNESDAY, period1, lab));
		List<Conflict> all = conflictService.conflicts(null);
		assertThat(all).filteredOn(c -> c.type() == Type.TEACHER_DOUBLE_BOOKED).hasSize(1);
		assertThat(all).filteredOn(c -> c.type() == Type.ROOM_DOUBLE_BOOKED).hasSize(1);
	}

	@Test
	void aSlotOnADayThatBecameAWeeklyOffIsReported() {
		com.operion.organisation.OrganisationConfiguration configuration =
				new com.operion.organisation.OrganisationConfiguration(TenantContext.getOrganisationId(), "UTC");
		configuration.setWorkingDaysMask(0b0111110); // Tuesday-Saturday; Monday (holding Maths) is now off
		organisationConfigurationRepository.save(configuration);

		assertThat(conflictService.conflicts(null)).filteredOn(c -> c.type() == Type.WEEKLY_OFF)
				.singleElement().satisfies(c -> assertThat(c.dayOfWeek()).isEqualTo(DayOfWeek.MONDAY));
	}

	@Test
	void aGapRaisedAfterwardsIsAWarning() {
		timetableService.setEntry(sectionA, maths, asha, DayOfWeek.THURSDAY, period2);
		saveSettings(5, null, null);
		assertThat(conflictService.conflicts(null)).singleElement().satisfies(c -> {
			assertThat(c.type()).isEqualTo(Type.MIN_GAP_VIOLATED);
			assertThat(c.severity()).isEqualTo(Severity.WARNING);
			assertThat(c.periodLabel()).isEqualTo("Period 2");
		});
	}

	@Test
	void aSubstituteWhoIsNowTeachingElsewhereIsReported() {
		LocalDate candidate = LocalDate.now().plusDays(1);
		while (candidate.getDayOfWeek() != DayOfWeek.MONDAY) {
			candidate = candidate.plusDays(1);
		}
		LocalDate monday = candidate;
		TimetableEntry slot = entryRepository.findBySectionIdAndDayOfWeekAndPeriodId(sectionA.getId(), DayOfWeek.MONDAY, period1.getId()).orElseThrow();
		substitutionService.assign(slot, monday, bala, "fever");
		assertThat(conflictService.conflicts(null)).isEmpty();
		// Bala is later given a class of their own at that time.
		entryRepository.save(new TimetableEntry(year, sectionB, science, bala, DayOfWeek.MONDAY, period1, null));
		assertThat(conflictService.conflicts(null)).filteredOn(c -> c.type() == Type.SUBSTITUTE_CLASH)
				.singleElement().satisfies(c -> assertThat(c.message()).contains(monday.toString()).contains("teaching"));
	}

	@Test
	void aSymmetricDoubleCoverIsReportedOnce() {
		LocalDate candidate = LocalDate.now().plusDays(1);
		while (candidate.getDayOfWeek() != DayOfWeek.MONDAY) {
			candidate = candidate.plusDays(1);
		}
		LocalDate monday = candidate;
		Person carol = teacher("Carol", "Nair");
		academicService.assignTeacher(sectionB, science, carol, TeacherAssignmentType.SUBJECT, LocalDate.now().minusDays(60));
		timetableService.setEntry(sectionB, science, carol, DayOfWeek.MONDAY, period1);
		TimetableEntry slotA = entryRepository.findBySectionIdAndDayOfWeekAndPeriodId(sectionA.getId(), DayOfWeek.MONDAY, period1.getId()).orElseThrow();
		TimetableEntry slotB = entryRepository.findBySectionIdAndDayOfWeekAndPeriodId(sectionB.getId(), DayOfWeek.MONDAY, period1.getId()).orElseThrow();
		// assign() refuses a double cover, so write both rows directly.
		substitutionRepository.save(new TimetableSubstitution(slotA, monday, asha, bala, "fever"));
		substitutionRepository.save(new TimetableSubstitution(slotB, monday, carol, bala, "fever"));
		assertThat(conflictService.conflicts(null)).filteredOn(c -> c.type() == Type.SUBSTITUTE_CLASH)
				.singleElement().satisfies(c -> assertThat(c.message()).contains("covering"));
	}
}
