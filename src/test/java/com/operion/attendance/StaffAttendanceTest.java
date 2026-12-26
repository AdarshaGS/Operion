package com.operion.attendance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;

import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentType;
import com.operion.academic.WorkingCalendarEntry;
import com.operion.academic.WorkingCalendarEntryRepository;
import com.operion.academic.WorkingCalendarEntryType;
import com.operion.attendance.api.AttendanceDayStatusResponse;
import com.operion.attendance.api.BulkStaffMarkRequest;
import com.operion.attendance.api.CheckInStaffRequest;
import com.operion.attendance.api.StaffAttendanceController;
import com.operion.calendar.WorkingDayService;
import com.operion.organisation.OrganisationConfigurationRepository;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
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
 * Proves StaffAttendance is a genuinely separate flow from student attendance - one row
 * per person per day, check-out can't happen twice, per ai-context/erp-system-plan.md §3.1.
 *
 * AttendanceService is constructed by hand rather than @Import'd - see
 * StudentAttendanceLifecycleTest for why.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StaffAttendanceTest {

	private AttendanceService attendanceService;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private StudentAttendanceRepository studentAttendanceRepository;

	@Autowired
	private ClassAttendanceRegisterRepository classAttendanceRegisterRepository;

	@Autowired
	private AttendanceCorrectionRepository attendanceCorrectionRepository;

	@Autowired
	private StaffAttendanceRepository staffAttendanceRepository;

	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private TeacherAssignmentRepository teacherAssignmentRepository;
	@Autowired private PlatformTransactionManager transactionManager;
	@Autowired private WorkingCalendarEntryRepository workingCalendarEntryRepository;
	@Autowired private OrganisationConfigurationRepository organisationConfigurationRepository;

	@BeforeEach
	void setUpAttendanceService() {
		attendanceService = new AttendanceService(studentAttendanceRepository, classAttendanceRegisterRepository,
				attendanceCorrectionRepository, staffAttendanceRepository, new AuditLogService(auditLogRepository, new ObjectMapper()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void checksInAndOutAndRejectsDoubleMarkingTheSameDay() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Test School", "Test School Trust", "staff-attendance-school"));
		TenantContext.set(organisation.getId(), null);

		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		Person teacher = personRepository.save(new Person("Anil", "Rao"));
		LocalDate date = LocalDate.of(2025, 7, 1);
		Instant checkInTime = Instant.parse("2025-07-01T03:30:00Z");

		StaffAttendance attendance = attendanceService.markStaffAttendance(
				teacher, campus, date, AttendanceStatus.PRESENT, checkInTime, null);
		assertThat(attendance.getCheckOutTime()).isNull();

		assertThatThrownBy(() -> attendanceService.markStaffAttendance(
				teacher, campus, date, AttendanceStatus.PRESENT, checkInTime, null))
				.isInstanceOf(IllegalStateException.class);

		Instant checkOutTime = Instant.parse("2025-07-01T10:00:00Z");
		StaffAttendance checkedOut = attendanceService.checkOutStaff(attendance, checkOutTime);
		assertThat(checkedOut.getCheckOutTime()).isEqualTo(checkOutTime);

		assertThatThrownBy(() -> attendanceService.checkOutStaff(checkedOut, checkOutTime))
				.isInstanceOf(IllegalStateException.class);

		assertThat(staffAttendanceRepository.findByCampusIdAndAttendanceDate(campus.getId(), date)).hasSize(1);
	}

	private Person staff(String first, Campus campus, Designation designation) {
		Person person = personRepository.save(new Person(first, "Staff"));
		staffProfileRepository.save(new StaffProfile(person, campus, "EMP-" + person.getId(), designation, null,
				LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
		return person;
	}

	@Test
	void rosterListsOnlyStaffWithAnActiveTeacherAssignmentInTheYearAndCampus() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Roster School", "Roster Trust", "staff-roster-school"));
		TenantContext.set(organisation.getId(), null);
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		Campus other = campusRepository.save(new Campus("North Campus", "NORTH"));
		Designation designation = designationRepository.save(new Designation("Teacher"));
		AcademicYear year = academicYearRepository
				.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		AcademicYear oldYear = academicYearRepository
				.save(new AcademicYear("2024-2025", LocalDate.of(2024, 6, 1), LocalDate.of(2025, 4, 30)));
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, "PRIMARY"));
		Section section = sectionRepository
				.save(new Section(schoolClassRepository.save(new SchoolClass(year, campus, grade, null)), "A", 40, null));
		Section oldSection = sectionRepository
				.save(new Section(schoolClassRepository.save(new SchoolClass(oldYear, campus, grade, null)), "A", 40, null));

		Person teacher = staff("Tara", campus, designation);
		Person orgWideTeacher = staff("Omar", null, designation);
		Person nonTeaching = staff("Nina", campus, designation);
		Person lastYearTeacher = staff("Leo", campus, designation);
		Person otherCampusTeacher = staff("Cara", other, designation);
		for (Person p : List.of(teacher, orgWideTeacher, otherCampusTeacher)) {
			teacherAssignmentRepository.save(new TeacherAssignment(year, section, null, p,
					TeacherAssignmentType.HOMEROOM, LocalDate.of(2025, 6, 1)));
		}
		teacherAssignmentRepository.save(new TeacherAssignment(oldYear, oldSection, null, lastYearTeacher,
				TeacherAssignmentType.HOMEROOM, LocalDate.of(2024, 6, 1)));

		List<StaffProfile> roster = staffProfileRepository.findTeachingStaffForRoster(campus.getId(), year.getId(),
				List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE));

		assertThat(roster).extracting(profile -> profile.getPerson().getId())
				.containsExactlyInAnyOrder(teacher.getId(), orgWideTeacher.getId())
				.doesNotContain(nonTeaching.getId(), lastYearTeacher.getId(), otherCampusTeacher.getId());
	}

	@Test
	void bulkMarkSavesAllRowsAndRollsBackEntirelyOnADuplicate() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Bulk School", "Bulk Trust", "staff-bulk-school"));
		TenantContext.set(organisation.getId(), null);
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		Person first = personRepository.save(new Person("Anil", "Rao"));
		Person second = personRepository.save(new Person("Bela", "Rao"));
		Person third = personRepository.save(new Person("Chitra", "Rao"));
		LocalDate date = LocalDate.of(2025, 7, 1);
		TransactionTemplate tx = new TransactionTemplate(transactionManager);

		tx.executeWithoutResult(status -> attendanceService.markStaffAttendanceBulk(campus, date, List.of(
				new AttendanceService.StaffMark(first, AttendanceStatus.PRESENT, null, null),
				new AttendanceService.StaffMark(second, AttendanceStatus.ABSENT, null, "sick"))));
		assertThat(staffAttendanceRepository.findByCampusIdAndAttendanceDate(campus.getId(), date)).hasSize(2);

		// third is new, second is already marked: nothing from the batch may persist.
		assertThatThrownBy(() -> tx.executeWithoutResult(status -> attendanceService.markStaffAttendanceBulk(campus, date,
				List.of(new AttendanceService.StaffMark(third, AttendanceStatus.PRESENT, null, null),
						new AttendanceService.StaffMark(second, AttendanceStatus.PRESENT, null, null)))))
				.isInstanceOf(IllegalStateException.class);
		assertThat(staffAttendanceRepository.findByCampusIdAndAttendanceDate(campus.getId(), date)).hasSize(2);
	}

	@Test
	void staffAttendanceIsRefusedOnAHolidayAndAWeeklyOffButAcceptedOnAWorkingDay() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Holiday School", "Holiday Trust", "staff-holiday-school"));
		TenantContext.set(organisation.getId(), null);
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		Designation designation = designationRepository.save(new Designation("Teacher"));
		AcademicYear year = academicYearRepository
				.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Person teacher = staff("Hari", campus, designation);
		LocalDate holiday = LocalDate.of(2025, 12, 25); // a Thursday
		LocalDate sunday = LocalDate.of(2025, 12, 28);
		LocalDate workingDay = LocalDate.of(2025, 12, 26);
		workingCalendarEntryRepository.save(
				new WorkingCalendarEntry(year, null, holiday, "Christmas", WorkingCalendarEntryType.HOLIDAY));
		StaffAttendanceController controller = new StaffAttendanceController(attendanceService, personRepository,
				campusRepository, staffAttendanceRepository, staffProfileRepository,
				new WorkingDayService(workingCalendarEntryRepository, organisationConfigurationRepository));
		BulkStaffMarkRequest.Mark present = new BulkStaffMarkRequest.Mark(teacher.getId(), "PRESENT", null, null);

		assertThatThrownBy(() -> controller.markBulk(new BulkStaffMarkRequest(campus.getId(), holiday, List.of(present))))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("holiday (Christmas)");
		assertThatThrownBy(() -> controller.mark(
				new CheckInStaffRequest(teacher.getId(), campus.getId(), holiday, "PRESENT", null, null)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("holiday");
		assertThatThrownBy(() -> controller.markBulk(new BulkStaffMarkRequest(campus.getId(), sunday, List.of(present))))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("weekly off");
		assertThat(staffAttendanceRepository.findByAttendanceDate(holiday)).isEmpty();
		assertThat(staffAttendanceRepository.findByAttendanceDate(sunday)).isEmpty();

		assertThat(controller.dayStatus(campus.getId(), holiday))
				.isEqualTo(new AttendanceDayStatusResponse(holiday, false, "HOLIDAY", "Christmas"));
		assertThat(controller.dayStatus(campus.getId(), sunday).kind()).isEqualTo("WEEKLY_OFF");
		assertThat(controller.dayStatus(campus.getId(), workingDay).working()).isTrue();

		assertThat(controller.markBulk(new BulkStaffMarkRequest(campus.getId(), workingDay, List.of(present)))).hasSize(1);
	}
}
