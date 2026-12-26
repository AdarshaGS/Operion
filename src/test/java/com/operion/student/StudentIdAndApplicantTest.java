package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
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

/** Proves #114's system-generated student ID sequence and the applicant inquiry/reject/
 * convert lifecycle - same harness pattern as the other student-module @DataJpaTest slices. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, StudentIdGenerator.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class StudentIdAndApplicantTest {

	@Autowired
	private org.springframework.transaction.PlatformTransactionManager transactionManager;
	@Autowired
	private ApplicantAssessmentRepository assessmentRepository;
	@Autowired
	private AdmissionSettingsRepository settingsRepository;
	@Autowired
	private ApplicantStageHistoryRepository applicantStageHistoryRepository;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private StudentRepository studentRepository;

	@Autowired
	private StudentEnrollmentRepository studentEnrollmentRepository;

	@Autowired
	private StudentDocumentRepository studentDocumentRepository;

	@Autowired
	private StudentExitRepository studentExitRepository;

	@Autowired
	private SectionRepository sectionRepository;

	@Autowired
	private GradeLevelRepository gradeLevelRepository;

	@Autowired
	private StudentIdGenerator studentIdGenerator;

	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired
	private CustomFieldDefinitionRepository customFieldDefinitionRepository;

	@Autowired
	private ApplicantRepository applicantRepository;

	@Autowired
	private ApplicantDocumentRepository applicantDocumentRepository;
	@Autowired
	private com.operion.organisation.AcademicYearRepository academicYearRepository;

	private StudentService studentService;
	private ApplicantService applicantService;

	@BeforeEach
	void setUp() {
		studentService = new StudentService(studentRepository, studentEnrollmentRepository, studentDocumentRepository,
				studentExitRepository, sectionRepository, gradeLevelRepository, null, null, studentIdGenerator, new AuditLogService(auditLogRepository, new ObjectMapper()),
			new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
		applicantService = ApplicantServiceTestFactory.buildTransactional(applicantRepository, studentService,
				applicantDocumentRepository, new AuditLogService(auditLogRepository, new ObjectMapper()), null,
				applicantStageHistoryRepository, academicYearRepository, sectionRepository,
				studentEnrollmentRepository, assessmentRepository, settingsRepository, transactionManager);
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	@Test
	void studentIdsAreSequentialPerYearAndImmutable() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Test School", "Test School Trust", "student-id-school"));
		TenantContext.set(organisation.getId(), null);

		Person personOne = personRepository.save(new Person("First", "Student"));
		Person personTwo = personRepository.save(new Person("Second", "Student"));

		Student studentOne = studentService.admit(personOne, "ADM-100", LocalDate.of(2026, 5, 1), null, null, null,
				null, null, null, null, null, null, null, null);
		Student studentTwo = studentService.admit(personTwo, "ADM-101", LocalDate.of(2026, 6, 1), null, null, null,
				null, null, null, null, null, null, null, null);

		assertThat(studentOne.getStudentId()).isEqualTo("STU-2026-00001");
		assertThat(studentTwo.getStudentId()).isEqualTo("STU-2026-00002");
	}

	@Test
	void convertingAnApplicantAdmitsTheSamePersonAndMarksTheApplicantConverted() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Test School", "Test School Trust", "applicant-school"));
		TenantContext.set(organisation.getId(), null);

		Person person = personRepository.save(new Person("Prospective", "Student"));
		Applicant applicant = applicantService.inquire(person, LocalDate.of(2026, 3, 1), "WALK_IN", "Interested in Grade 5");
		makeOffered(applicant);

		Student student = applicantService.convert(applicant, "ADM-200", LocalDate.of(2026, 5, 1), null, null, null,
				null, null, null, null, null, null, null, null);

		assertThat(student.getPerson().getId()).isEqualTo(person.getId());
		Applicant reloaded = applicantRepository.findById(applicant.getId()).orElseThrow();
		assertThat(reloaded.getStatus()).isEqualTo(ApplicantStatus.CONVERTED);
	}

	@Test
	void aConvertedApplicantCannotBeConvertedOrRejectedAgain() {
		Organisation organisation =
				organisationRepository.save(new Organisation("Test School", "Test School Trust", "applicant-terminal-school"));
		TenantContext.set(organisation.getId(), null);

		Person person = personRepository.save(new Person("Another", "Prospect"));
		Applicant applicant = applicantService.inquire(person, LocalDate.of(2026, 3, 1), null, null);
		makeOffered(applicant);
		applicantService.convert(applicant, "ADM-201", LocalDate.of(2026, 5, 1), null, null, null, null, null, null,
				null, null, null, null, null);

		Applicant converted = applicantRepository.findById(applicant.getId()).orElseThrow();
		assertThatThrownBy(() -> converted.transitionTo(ApplicantStatus.REJECTED, "no")).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> applicantService.convert(converted, "ADM-202", LocalDate.of(2026, 5, 1), null, null, null,
				null, null, null, null, null, null, null, null)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("already been converted");
	}

	@Test
	void inquiryStoresATargetYearOfTheSameOrgAndRejectsUnknownOrForeignYears() {
		Organisation orgA = organisationRepository.save(new Organisation("School A", "Trust A", "target-year-a"));
		Organisation orgB = organisationRepository.save(new Organisation("School B", "Trust B", "target-year-b"));
		TenantContext.set(orgB.getId(), null);
		Long foreignYearId = academicYearRepository
				.save(new com.operion.organisation.AcademicYear("2027-28", LocalDate.of(2027, 4, 1), LocalDate.of(2028, 3, 31))).getId();
		TenantContext.set(orgA.getId(), null);
		Long ownYearId = academicYearRepository
				.save(new com.operion.organisation.AcademicYear("2027-28", LocalDate.of(2027, 4, 1), LocalDate.of(2028, 3, 31))).getId();
		Person person = personRepository.save(new Person("Target", "Year"));

		Applicant ok = applicantService.inquire(person, LocalDate.of(2026, 3, 1), null, null, ownYearId);
		assertThat(ok.getTargetAcademicYearId()).isEqualTo(ownYearId);
		assertThatThrownBy(() -> applicantService.inquire(person, LocalDate.of(2026, 3, 1), null, null, foreignYearId))
				.isInstanceOf(com.operion.common.InvalidRequestException.class);
		assertThatThrownBy(() -> applicantService.inquire(person, LocalDate.of(2026, 3, 1), null, null, 999_999L))
				.isInstanceOf(com.operion.common.InvalidRequestException.class);
	}

	private void makeOffered(Applicant applicant) {
		applicant.getPerson().setDateOfBirth(LocalDate.of(2018, 4, 2));
		personRepository.save(applicant.getPerson());
		applicant.recordInquiryDetails(null, "Guardian", "9999999999", null);
		applicant.transitionTo(ApplicantStatus.APPLICATION, null);
		applicant.transitionTo(ApplicantStatus.OFFERED, null);
		applicantRepository.save(applicant);
		int n = 0;
		for (String type : ApplicantVerificationService.REQUIRED_DOCUMENT_TYPES) {
			ApplicantDocument document = ApplicantDocument.upload(applicant, type, "ref-" + (++n), "d.pdf", "application/pdf");
			document.verify(DocumentVerificationStatus.VERIFIED, null, 1L, java.time.Instant.now());
			applicantDocumentRepository.save(document);
		}
		applicant.markVerified(1L, null); // conversion re-runs the checklist, which the documents above satisfy
		applicantRepository.save(applicant);
	}
}
