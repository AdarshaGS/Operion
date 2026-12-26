package com.operion.attendance;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.attendance.api.AttendanceOverviewController;
import com.operion.attendance.api.AttendanceOverviewResponse;
import com.operion.attendance.api.LockSubmittedRegistersRequest;
import com.operion.attendance.api.LockSubmittedRegistersResponse;
import com.operion.attendance.api.StudentAttendanceController;
import com.operion.attendance.api.SubmitDraftRegistersRequest;
import com.operion.attendance.api.SubmitDraftRegistersResponse;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.attendance.AttendanceService.StudentAttendanceMark;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.AdmissionFeeClearanceMode;
import com.operion.student.AdmissionSettings;
import com.operion.student.AdmissionSettingsRepository;
import com.operion.student.FeeClearanceStatus;
import com.operion.student.Student;
import com.operion.student.StudentDocumentRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentExitRepository;
import com.operion.student.StudentIdGenerator;
import com.operion.student.StudentRepository;
import com.operion.student.StudentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Proves the register lifecycle (DRAFT -> SUBMITTED -> LOCKED) and its interaction with
 * marking/correction: a section+day can't be double-marked, corrections are allowed once
 * SUBMITTED but blocked once LOCKED, and every correction leaves a typed
 * AttendanceCorrection row plus a mirrored AuditLog entry. Per
 * ai-context/erp-system-plan.md §3.1.
 *
 * AttendanceService/AuditLogService are constructed by hand rather than @Import'd -
 * DataJpaTest's slice has no ObjectMapper bean, and there's no need to pull in Jackson
 * autoconfiguration just to unit-test this service.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, StudentIdGenerator.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StudentAttendanceLifecycleTest {

	private AttendanceService attendanceService;
	private StudentService studentService;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

	@Autowired
	private AcademicYearRepository academicYearRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private GradeLevelRepository gradeLevelRepository;

	@Autowired
	private SchoolClassRepository schoolClassRepository;

	@Autowired
	private SectionRepository sectionRepository;

	@Autowired
	private StudentRepository studentRepository;

	@Autowired
	private StudentEnrollmentRepository studentEnrollmentRepository;

	@Autowired
	private StudentDocumentRepository studentDocumentRepository;

	@Autowired
	private StudentExitRepository studentExitRepository;

	@Autowired
	private StudentIdGenerator studentIdGenerator;

	@Autowired
	private AdmissionSettingsRepository admissionSettingsRepository;

	@Autowired
	private StudentAttendanceRepository studentAttendanceRepository;

	@Autowired
	private ClassAttendanceRegisterRepository classAttendanceRegisterRepository;

	@Autowired
	private AttendanceCorrectionRepository attendanceCorrectionRepository;

	@Autowired
	private StaffAttendanceRepository staffAttendanceRepository;

	@Autowired
	private TeacherAssignmentRepository teacherAssignmentRepository;

	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired
	private CustomFieldDefinitionRepository customFieldDefinitionRepository;

	@BeforeEach
	void setUpAttendanceService() {
		attendanceService = new AttendanceService(studentAttendanceRepository, classAttendanceRegisterRepository,
				attendanceCorrectionRepository, staffAttendanceRepository, new AuditLogService(auditLogRepository, new ObjectMapper()));
		studentService = new StudentService(studentRepository, studentEnrollmentRepository, studentDocumentRepository,
			studentExitRepository, sectionRepository, gradeLevelRepository, null, null, studentIdGenerator, new AuditLogService(auditLogRepository, new ObjectMapper()),
			new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
	}

	@Autowired
	private com.operion.academic.WorkingCalendarEntryRepository workingCalendarEntryRepository;

	@Autowired
	private com.operion.organisation.OrganisationConfigurationRepository organisationConfigurationRepository;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private record Fixture(AcademicYear academicYear, Section section, StudentEnrollment enrollment) {
	}

	private Fixture setUpFixture(String orgSlug, String admissionNumber) {
		Organisation organisation =
				organisationRepository.save(new Organisation("Test School", "Test School Trust", orgSlug));
		TenantContext.set(organisation.getId(), null);

		AcademicYear academicYear = academicYearRepository.save(
				new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(academicYear, campus, grade5, null));
		Section section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Person person = personRepository.save(new Person("Meera", "Nair"));

		Student student = studentService.admit(
				person, admissionNumber, LocalDate.of(2025, 5, 1), null, null, null, null, null, null, "Indian", null, null, null, null);
		StudentEnrollment enrollment = studentService.enroll(student, academicYear, section, 12, LocalDate.of(2025, 6, 1));

		return new Fixture(academicYear, section, enrollment);
	}

	@Test
	void marksAttendanceAndRejectsDoubleMarkingTheSameDay() {
		Fixture fixture = setUpFixture("attendance-mark-school", "ADM-100");
		LocalDate date = LocalDate.of(2025, 7, 1);
		List<StudentAttendanceMark> marks =
				List.of(new StudentAttendanceMark(fixture.enrollment(), AttendanceStatus.PRESENT, false, null));

		ClassAttendanceRegister register =
				attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date, marks);

		assertThat(register.getRegisterStatus()).isEqualTo(ClassAttendanceRegisterStatus.DRAFT);
		List<StudentAttendance> entries =
				studentAttendanceRepository.findBySectionIdAndAttendanceDate(fixture.section().getId(), date);
		assertThat(entries).hasSize(1);
		assertThat(entries.get(0).getAttendanceStatus()).isEqualTo(AttendanceStatus.PRESENT);
		assertThat(entries.get(0).getSchoolClass().getId()).isEqualTo(fixture.section().getSchoolClass().getId());

		assertThatThrownBy(() -> attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date, marks))
				.isInstanceOf(IllegalStateException.class);
	}

	/** Attendance is deliberately not gated by the admission fee: a PENDING student in BLOCK mode is still marked, submitted, corrected and locked. */
	@Test
	void attendanceIsStillMarkedForAPendingStudentInBlockMode() {
		Fixture fixture = setUpFixture("attendance-fee-block-school", "ADM-120");
		AdmissionSettings settings = new AdmissionSettings();
		settings.setFeeClearanceMode(AdmissionFeeClearanceMode.BLOCK);
		admissionSettingsRepository.save(settings);
		StudentEnrollment pending = studentEnrollmentRepository.findById(fixture.enrollment().getId()).orElseThrow();
		pending.changeFeeClearanceStatus(FeeClearanceStatus.PENDING);
		pending = studentEnrollmentRepository.save(pending);
		LocalDate date = LocalDate.of(2025, 7, 4);

		ClassAttendanceRegister register = attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date,
				List.of(new StudentAttendanceMark(pending, AttendanceStatus.ABSENT, false, null)));
		StudentAttendance attendance = studentAttendanceRepository.findBySectionIdAndAttendanceDate(fixture.section().getId(), date).get(0);
		ClassAttendanceRegister submitted = attendanceService.submitRegister(register);
		StudentAttendance corrected = attendanceService.correct(attendance, AttendanceStatus.PRESENT, "Marked absent by mistake");
		ClassAttendanceRegister locked = attendanceService.lockRegister(submitted);

		assertThat(corrected.getAttendanceStatus()).isEqualTo(AttendanceStatus.PRESENT);
		assertThat(locked.getRegisterStatus()).isEqualTo(ClassAttendanceRegisterStatus.LOCKED);
		assertThat(studentEnrollmentRepository.findById(pending.getId()).orElseThrow().getFeeClearanceStatus()).isEqualTo(FeeClearanceStatus.PENDING);
	}

	@Test
	void correctionIsAllowedAfterSubmitButBlockedAfterLock() {
		Fixture fixture = setUpFixture("attendance-correct-school", "ADM-101");
		LocalDate date = LocalDate.of(2025, 7, 2);
		List<StudentAttendanceMark> marks =
				List.of(new StudentAttendanceMark(fixture.enrollment(), AttendanceStatus.ABSENT, false, null));

		ClassAttendanceRegister draftRegister =
				attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date, marks);
		StudentAttendance attendance =
				studentAttendanceRepository.findBySectionIdAndAttendanceDate(fixture.section().getId(), date).get(0);

		assertThatThrownBy(() -> attendanceService.lockRegister(draftRegister)).isInstanceOf(IllegalStateException.class);

		ClassAttendanceRegister submittedRegister = attendanceService.submitRegister(draftRegister);
		assertThat(submittedRegister.getRegisterStatus()).isEqualTo(ClassAttendanceRegisterStatus.SUBMITTED);

		StudentAttendance corrected = attendanceService.correct(attendance, AttendanceStatus.PRESENT, "Marked absent by mistake");
		assertThat(corrected.getAttendanceStatus()).isEqualTo(AttendanceStatus.PRESENT);

		List<AttendanceCorrection> corrections = attendanceCorrectionRepository.findByStudentAttendanceId(attendance.getId());
		assertThat(corrections).hasSize(1);
		assertThat(corrections.get(0).getPreviousStatus()).isEqualTo(AttendanceStatus.ABSENT);
		assertThat(corrections.get(0).getNewStatus()).isEqualTo(AttendanceStatus.PRESENT);
		assertThat(auditLogRepository.findAll()).anyMatch(log -> log.getEntityType().equals("StudentAttendance"));

		ClassAttendanceRegister lockedRegister = attendanceService.lockRegister(submittedRegister);
		assertThat(lockedRegister.getRegisterStatus()).isEqualTo(ClassAttendanceRegisterStatus.LOCKED);

		StudentAttendance reloaded = studentAttendanceRepository.findById(attendance.getId()).orElseThrow();
		assertThatThrownBy(() -> attendanceService.correct(reloaded, AttendanceStatus.ABSENT, "Too late"))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void overviewRollsUpEnrolmentMarkedCountsAndPendingSections() {
		Fixture fixture = setUpFixture("attendance-overview-school", "ADM-110");
		LocalDate date = LocalDate.of(2025, 7, 3);
		Section sectionB = sectionRepository.save(new Section(fixture.section().getSchoolClass(), "B", 40, null));
		Student second = studentService.admit(personRepository.save(new Person("Arjun", "Rao")), "ADM-111", LocalDate.of(2025, 5, 1), null, null, null,
				null, null, null, "Indian", null, null, null, null);
		studentService.enroll(second, fixture.academicYear(), sectionB, 5, LocalDate.of(2025, 6, 1));
		attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date,
				List.of(new StudentAttendanceMark(fixture.enrollment(), AttendanceStatus.ABSENT, false, null)));

		AttendanceOverviewResponse overview = new AttendanceOverviewController(studentEnrollmentRepository, studentAttendanceRepository,
				classAttendanceRegisterRepository, staffAttendanceRepository, teacherAssignmentRepository).overview(date, null, null);

		assertThat(overview.studentsEnrolled()).isEqualTo(2);
		assertThat(overview.absent()).isEqualTo(1);
		assertThat(overview.present()).isZero();
		assertThat(overview.classesTotal()).isEqualTo(2);
		assertThat(overview.classesNotRecorded()).isEqualTo(1);
		assertThat(overview.classes()).extracting(AttendanceOverviewResponse.ClassRow::classLabel).containsExactly("Grade 5 - A", "Grade 5 - B");
		AttendanceOverviewResponse.ClassRow recorded = overview.classes().get(0);
		assertThat(recorded.status()).isEqualTo("RECORDED");
		assertThat(recorded.registerStatus()).isEqualTo("DRAFT");
		assertThat(recorded.teacher()).isNull();
		assertThat(recorded.marked()).isEqualTo(1);
		assertThat(recorded.ratePercent()).isZero();
		assertThat(overview.classes().get(1).status()).isEqualTo("PENDING");
		assertThat(overview.activity()).extracting(AttendanceOverviewResponse.Activity::kind).containsExactly("RECORDED", "PENDING");
		assertThat(overview.activity().get(0).detail()).isEqualTo("0 present, 1 absent");
	}

	@Test
	void markingIsRejectedOnAWeeklyOffAHolidayAndAFutureDate() {
		Fixture fixture = setUpFixture("attendance-working-day-school", "ADM-120");
		var workingDayService = new com.operion.calendar.WorkingDayService(workingCalendarEntryRepository, organisationConfigurationRepository);
		var sectionRepositoryMock = org.mockito.Mockito.mock(SectionRepository.class);
		org.mockito.Mockito.when(sectionRepositoryMock.findById(fixture.section().getId())).thenReturn(java.util.Optional.of(fixture.section()));
		var controller = new com.operion.attendance.api.StudentAttendanceController(attendanceService, null, sectionRepositoryMock,
				studentEnrollmentRepository, classAttendanceRegisterRepository, studentAttendanceRepository, attendanceCorrectionRepository,
				workingDayService, org.mockito.Mockito.mock(com.operion.attendance.AttendanceAccessService.class), null);
		Long sectionId = fixture.section().getId();
		Long enrollmentId = fixture.enrollment().getId();
		java.util.function.Function<LocalDate, com.operion.attendance.api.MarkAttendanceRequest> request = date ->
				new com.operion.attendance.api.MarkAttendanceRequest(date, List.of(
						new com.operion.attendance.api.StudentMarkEntry(enrollmentId, "PRESENT", false, null)));

		LocalDate sunday = LocalDate.of(2025, 7, 6);
		assertThatThrownBy(() -> controller.mark(sectionId, request.apply(sunday)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("weekly off");

		LocalDate holiday = LocalDate.of(2025, 7, 7);
		workingCalendarEntryRepository.save(new com.operion.academic.WorkingCalendarEntry(fixture.academicYear(), null, holiday,
				"Rain day", com.operion.academic.WorkingCalendarEntryType.HOLIDAY));
		assertThatThrownBy(() -> controller.mark(sectionId, request.apply(holiday)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("holiday (Rain day)");

		// The academic year in this fixture ends in the past, so a future date is rejected as outside the year first;
		// the future-date rule is covered by a year that runs on.
		AcademicYear running = academicYearRepository.save(new AcademicYear("2099-2100", LocalDate.of(2099, 6, 1), LocalDate.of(2100, 4, 30)));
		var futureSection = sectionRepository.save(new Section(schoolClassRepository.save(new SchoolClass(running,
				fixture.section().getSchoolClass().getCampus(), fixture.section().getSchoolClass().getGradeLevel(), null)), "F", 40, null));
		org.mockito.Mockito.when(sectionRepositoryMock.findById(futureSection.getId())).thenReturn(java.util.Optional.of(futureSection));
		assertThatThrownBy(() -> controller.mark(futureSection.getId(), request.apply(LocalDate.of(2099, 6, 2))))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("future date");
	}

	/** A second campus and a second academic year, each with one section holding one student. */
	private Section sectionInCampusAndYear(Campus campus, AcademicYear year, String gradeName, int gradeOrder, String admissionNumber) {
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel(gradeName, gradeOrder, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade, null));
		Section section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Student student = studentService.admit(personRepository.save(new Person("Kid", admissionNumber)), admissionNumber, LocalDate.of(2025, 5, 1),
				null, null, null, null, null, null, "Indian", null, null, null, null);
		studentService.enroll(student, year, section, 1, LocalDate.of(2025, 6, 1));
		return section;
	}

	private AttendanceOverviewController overviewController() {
		return new AttendanceOverviewController(studentEnrollmentRepository, studentAttendanceRepository,
				classAttendanceRegisterRepository, staffAttendanceRepository, teacherAssignmentRepository);
	}

	@Test
	void overviewIsFilteredByCampusAndAcademicYear() {
		Fixture fixture = setUpFixture("attendance-overview-filter-school", "ADM-120");
		LocalDate date = LocalDate.of(2025, 7, 3);
		Campus otherCampus = campusRepository.save(new Campus("North Campus", "NORTH"));
		AcademicYear otherYear = academicYearRepository.save(new AcademicYear("2024-2025", LocalDate.of(2024, 6, 1), LocalDate.of(2025, 4, 30)));
		Section otherCampusSection = sectionInCampusAndYear(otherCampus, fixture.academicYear(), "Grade 6", 6, "ADM-121");
		Section otherYearSection = sectionInCampusAndYear(fixture.section().getSchoolClass().getCampus(), otherYear, "Grade 7", 7, "ADM-122");
		Long campusId = fixture.section().getSchoolClass().getCampus().getId();
		Long yearId = fixture.academicYear().getId();

		assertThat(overviewController().overview(date, null, null).classesTotal()).isEqualTo(3);

		AttendanceOverviewResponse byCampus = overviewController().overview(date, campusId, null);
		assertThat(byCampus.classes()).extracting(AttendanceOverviewResponse.ClassRow::sectionId)
				.containsExactlyInAnyOrder(fixture.section().getId(), otherYearSection.getId());
		AttendanceOverviewResponse byYear = overviewController().overview(date, null, yearId);
		assertThat(byYear.classes()).extracting(AttendanceOverviewResponse.ClassRow::sectionId)
				.containsExactlyInAnyOrder(fixture.section().getId(), otherCampusSection.getId());
		AttendanceOverviewResponse both = overviewController().overview(date, campusId, yearId);
		assertThat(both.classes()).extracting(AttendanceOverviewResponse.ClassRow::sectionId).containsExactly(fixture.section().getId());
		assertThat(both.studentsEnrolled()).isEqualTo(1);
	}

	@Test
	void bulkLockLocksOnlySubmittedRegistersInScopeAndSkipsClosedYears() {
		Fixture fixture = setUpFixture("attendance-bulk-lock-school", "ADM-130");
		LocalDate date = LocalDate.of(2025, 7, 3);
		Campus otherCampus = campusRepository.save(new Campus("North Campus", "NORTH"));
		Section draftSection = sectionInCampusAndYear(fixture.section().getSchoolClass().getCampus(), fixture.academicYear(), "Grade 6", 6, "ADM-131");
		Section otherCampusSection = sectionInCampusAndYear(otherCampus, fixture.academicYear(), "Grade 7", 7, "ADM-132");
		AcademicYear closingYear = academicYearRepository.save(new AcademicYear("2023-2024", LocalDate.of(2023, 6, 1), LocalDate.of(2024, 4, 30)));
		Section closedYearSection = sectionInCampusAndYear(fixture.section().getSchoolClass().getCampus(), closingYear, "Grade 8", 8, "ADM-133");

		ClassAttendanceRegister inScope = attendanceService.markDailyAttendance(fixture.academicYear(), fixture.section(), date,
				List.of(new StudentAttendanceMark(fixture.enrollment(), AttendanceStatus.PRESENT, false, null)));
		attendanceService.submitRegister(inScope);
		attendanceService.markDailyAttendance(fixture.academicYear(), draftSection, date, List.of());
		ClassAttendanceRegister otherCampusRegister = attendanceService.markDailyAttendance(fixture.academicYear(), otherCampusSection, date, List.of());
		attendanceService.submitRegister(otherCampusRegister);
		ClassAttendanceRegister closedYearRegister = attendanceService.markDailyAttendance(closingYear, closedYearSection, date, List.of());
		attendanceService.submitRegister(closedYearRegister);
		closingYear.close();
		academicYearRepository.save(closingYear);

		StudentAttendanceController controller = new StudentAttendanceController(attendanceService, null, null, null,
				classAttendanceRegisterRepository, null, null, null, null, null);
		Long campusId = fixture.section().getSchoolClass().getCampus().getId();
		LockSubmittedRegistersResponse result = controller.lockSubmitted(new LockSubmittedRegistersRequest(date, campusId, null));

		assertThat(result.lockedCount()).isEqualTo(1);
		assertThat(result.skippedCount()).isEqualTo(1);
		assertThat(classAttendanceRegisterRepository.findById(inScope.getId()).orElseThrow().getRegisterStatus())
				.isEqualTo(ClassAttendanceRegisterStatus.LOCKED);
		assertThat(classAttendanceRegisterRepository.findBySectionIdAndAttendanceDate(draftSection.getId(), date).orElseThrow().getRegisterStatus())
				.isEqualTo(ClassAttendanceRegisterStatus.DRAFT);
		assertThat(classAttendanceRegisterRepository.findById(otherCampusRegister.getId()).orElseThrow().getRegisterStatus())
				.isEqualTo(ClassAttendanceRegisterStatus.SUBMITTED);
		assertThat(classAttendanceRegisterRepository.findById(closedYearRegister.getId()).orElseThrow().getRegisterStatus())
				.isEqualTo(ClassAttendanceRegisterStatus.SUBMITTED);
	}

	@Test
	void bulkSubmitCoversOnlyMarkedDraftsTheCallerMayMarkAndSkipsClosedYears() {
		Fixture fixture = setUpFixture("attendance-bulk-submit-school", "ADM-140");
		LocalDate date = LocalDate.of(2025, 7, 3);
		Campus campus = fixture.section().getSchoolClass().getCampus();
		Campus otherCampus = campusRepository.save(new Campus("North Campus", "NORTH"));
		AcademicYear closingYear = academicYearRepository.save(new AcademicYear("2023-2024", LocalDate.of(2023, 6, 1), LocalDate.of(2024, 4, 30)));
		Section notMine = sectionInCampusAndYear(campus, fixture.academicYear(), "Grade 6", 6, "ADM-141");
		Section otherCampusSection = sectionInCampusAndYear(otherCampus, fixture.academicYear(), "Grade 7", 7, "ADM-142");
		Section closedYearSection = sectionInCampusAndYear(campus, closingYear, "Grade 8", 8, "ADM-143");
		Section unmarkedSection = sectionInCampusAndYear(campus, fixture.academicYear(), "Grade 9", 9, "ADM-144");

		ClassAttendanceRegister mine = markAllPresent(fixture.academicYear(), fixture.section(), date);
		ClassAttendanceRegister notMineRegister = markAllPresent(fixture.academicYear(), notMine, date);
		ClassAttendanceRegister otherCampusRegister = markAllPresent(fixture.academicYear(), otherCampusSection, date);
		ClassAttendanceRegister closedYearRegister = markAllPresent(closingYear, closedYearSection, date);
		ClassAttendanceRegister unmarkedRegister = attendanceService.markDailyAttendance(fixture.academicYear(), unmarkedSection, date, List.of());
		closingYear.close();
		academicYearRepository.save(closingYear);

		AttendanceAccessService accessService = org.mockito.Mockito.mock(AttendanceAccessService.class);
		StudentAttendanceController controller = new StudentAttendanceController(attendanceService, null, null, null,
				classAttendanceRegisterRepository, studentAttendanceRepository, null, null, accessService, null);

		// A class teacher: own sections only, and the section they may not mark is in neither count.
		org.mockito.Mockito.when(accessService.markableSections(org.mockito.ArgumentMatchers.any())).thenReturn(
				new AttendanceAccessService.MarkableSections(AttendanceAccessService.MarkScope.OWN,
						List.of(fixture.section().getId(), closedYearSection.getId(), unmarkedSection.getId()), List.of()));
		SubmitDraftRegistersResponse own = controller.submitDrafts(new SubmitDraftRegistersRequest(date, campus.getId(), null));
		assertThat(own.submittedCount()).isEqualTo(1);
		assertThat(own.skippedCount()).isEqualTo(2);
		assertThat(statusOf(mine)).isEqualTo(ClassAttendanceRegisterStatus.SUBMITTED);
		assertThat(statusOf(notMineRegister)).isEqualTo(ClassAttendanceRegisterStatus.DRAFT);
		assertThat(statusOf(closedYearRegister)).isEqualTo(ClassAttendanceRegisterStatus.DRAFT);
		assertThat(statusOf(unmarkedRegister)).isEqualTo(ClassAttendanceRegisterStatus.DRAFT);

		// Any-section scope takes the rest of the campus, never another campus.
		org.mockito.Mockito.when(accessService.markableSections(org.mockito.ArgumentMatchers.any())).thenReturn(
				new AttendanceAccessService.MarkableSections(AttendanceAccessService.MarkScope.ALL, List.of(), List.of()));
		assertThat(controller.submitDrafts(new SubmitDraftRegistersRequest(date, campus.getId(), null)).submittedCount()).isEqualTo(1);
		assertThat(statusOf(notMineRegister)).isEqualTo(ClassAttendanceRegisterStatus.SUBMITTED);
		assertThat(statusOf(otherCampusRegister)).isEqualTo(ClassAttendanceRegisterStatus.DRAFT);
	}

	private ClassAttendanceRegister markAllPresent(AcademicYear year, Section section, LocalDate date) {
		return attendanceService.markDailyAttendance(year, section, date,
				studentEnrollmentRepository.findBySectionIdAndCurrentTrue(section.getId()).stream()
						.map(enrollment -> new StudentAttendanceMark(enrollment, AttendanceStatus.PRESENT, false, null)).toList());
	}

	private ClassAttendanceRegisterStatus statusOf(ClassAttendanceRegister register) {
		return classAttendanceRegisterRepository.findById(register.getId()).orElseThrow().getRegisterStatus();
	}
}
