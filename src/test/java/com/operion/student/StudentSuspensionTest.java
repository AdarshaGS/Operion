package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.attendance.AttendanceStatus;
import com.operion.attendance.SuspensionAttendanceDefault;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, StudentIdGenerator.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StudentSuspensionTest {

	private static final LocalDate D1 = LocalDate.of(2025, 7, 1);

	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private StudentRepository studentRepository;
	@Autowired private StudentEnrollmentRepository studentEnrollmentRepository;
	@Autowired private StudentDocumentRepository studentDocumentRepository;
	@Autowired private StudentExitRepository studentExitRepository;
	@Autowired private StudentSuspensionRepository suspensionRepository;
	@Autowired private StudentIdGenerator studentIdGenerator;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private CustomFieldDefinitionRepository customFieldDefinitionRepository;
	@Autowired private PlatformTransactionManager transactionManager;

	private StudentService studentService;
	private StudentSuspensionService service;
	private AcademicYear year;
	private Section section;
	private int nextRoll = 1;

	@BeforeEach
	void setUp() {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		studentService = TransactionalServiceProxy.of(new StudentService(studentRepository, studentEnrollmentRepository,
				studentDocumentRepository, studentExitRepository, sectionRepository, gradeLevelRepository, null, null,
				studentIdGenerator, audit, new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper())),
				transactionManager);
		service = TransactionalServiceProxy.of(new StudentSuspensionService(suspensionRepository, studentEnrollmentRepository, audit),
				transactionManager);
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Trust", "suspension-" + java.util.UUID.randomUUID().toString().substring(0, 8)));
		TenantContext.set(organisation.getId(), 7L);
		year = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		section = sectionRepository.save(new Section(
				schoolClassRepository.save(new SchoolClass(year, campus, grade5, null)), "A", 40, null));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Student activeStudent(String admissionNumber) {
		Person person = personRepository.save(new Person("S" + admissionNumber, "Test"));
		Student student = studentService.admit(person, admissionNumber, LocalDate.of(2025, 5, 1), null, null, null, null,
				null, null, null, null, null, null, null);
		studentService.enroll(student, year, section, nextRoll++, LocalDate.of(2025, 6, 1));
		return studentRepository.findById(student.getId()).orElseThrow();
	}

	@Test
	void recordingKeepsTheStudentActiveAndStoresTheApprover() {
		Student student = activeStudent("ADM-1");
		StudentSuspension s = service.record(student, StudentSuspensionKind.SUSPENSION, D1, D1.plusDays(4), "Fighting", 7L);

		assertThat(s.getApprovedBy()).isEqualTo(7L);
		assertThat(studentRepository.findById(student.getId()).orElseThrow().getStatus()).isEqualTo(StudentStatus.ACTIVE);
		assertThat(studentEnrollmentRepository.findByStudentIdAndCurrentTrue(student.getId())).isPresent();
	}

	@Test
	void overlappingPeriodsAreRejectedIncludingOpenEndedLeave() {
		Student student = activeStudent("ADM-2");
		service.record(student, StudentSuspensionKind.LONG_LEAVE, D1, null, "Medical", 7L);

		assertThatThrownBy(() -> service.record(student, StudentSuspensionKind.SUSPENSION, D1.plusDays(10), D1.plusDays(12), "x", 7L))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("Overlaps");
		assertThatThrownBy(() -> service.record(student, StudentSuspensionKind.LONG_LEAVE, D1.minusDays(5), null, "x", 7L))
				.isInstanceOf(IllegalStateException.class);
		// Before the open-ended leave starts is fine.
		service.record(student, StudentSuspensionKind.SUSPENSION, D1.minusDays(5), D1.minusDays(1), "x", 7L);
	}

	@Test
	void nonActiveStudentIsRejected() {
		Person person = personRepository.save(new Person("Una", "Admitted"));
		Student admitted = studentService.admit(person, "ADM-3", LocalDate.of(2025, 5, 1), null, null, null, null, null,
				null, null, null, null, null, null);
		assertThatThrownBy(() -> service.record(admitted, StudentSuspensionKind.LONG_LEAVE, D1, null, "x", 7L))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void suspensionNeedsAnEndDateAndReason() {
		Student student = activeStudent("ADM-4");
		assertThatThrownBy(() -> service.record(student, StudentSuspensionKind.SUSPENSION, D1, null, "x", 7L))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.record(student, StudentSuspensionKind.LONG_LEAVE, D1, null, " ", 7L))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void endingEarlySetsEndedOnOnceAndFreesTheDates() {
		Student student = activeStudent("ADM-5");
		StudentSuspension s = service.record(student, StudentSuspensionKind.SUSPENSION, D1, D1.plusDays(9), "x", 7L);

		assertThatThrownBy(() -> service.end(s, D1.minusDays(1))).isInstanceOf(IllegalArgumentException.class);
		StudentSuspension ended = service.end(s, D1.plusDays(2));
		assertThat(ended.getEndedOn()).isEqualTo(D1.plusDays(2));
		assertThatThrownBy(() -> service.end(ended, D1.plusDays(3))).isInstanceOf(IllegalStateException.class);

		assertThat(service.activeOn(student.getId(), D1.plusDays(5))).isEmpty();
		service.record(student, StudentSuspensionKind.LONG_LEAVE, D1.plusDays(3), null, "Leave", 7L);
	}

	@Test
	void registerDefaultsFollowTheKindOnlyOnCoveredDates() {
		Student suspended = activeStudent("ADM-6");
		Student onLeave = activeStudent("ADM-7");
		Student normal = activeStudent("ADM-8");
		service.record(suspended, StudentSuspensionKind.SUSPENSION, D1, D1.plusDays(2), "x", 7L);
		service.record(onLeave, StudentSuspensionKind.LONG_LEAVE, D1, null, "y", 7L);
		List<Long> ids = List.of(suspended.getId(), onLeave.getId(), normal.getId());

		Map<Long, StudentSuspension> day = service.activeOn(ids, D1.plusDays(1));
		assertThat(day).containsOnlyKeys(suspended.getId(), onLeave.getId());
		assertThat(SuspensionAttendanceDefault.of(day.get(suspended.getId())).status()).isEqualTo(AttendanceStatus.ABSENT);
		assertThat(SuspensionAttendanceDefault.of(day.get(suspended.getId())).excused()).isTrue();
		assertThat(SuspensionAttendanceDefault.of(day.get(onLeave.getId())).status()).isEqualTo(AttendanceStatus.LEAVE);

		assertThat(service.activeOn(ids, D1.plusDays(3))).containsOnlyKeys(onLeave.getId());
		assertThat(service.activeOn(ids, D1.minusDays(1))).isEmpty();
	}
}
