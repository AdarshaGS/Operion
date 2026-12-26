package com.operion.examination;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.Subject;
import com.operion.academic.SubjectRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.examination.ExaminationService.BandInput;
import com.operion.examination.ExaminationService.MarkInput;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.modules.ModuleAccessService;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.AdmissionFeeGate;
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

/** Year-level results: compute outcomes, override with a reason, finalise/unfinalise, and the marks lock while finalised. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, StudentIdGenerator.class, AdmissionFeeGate.class, ModuleAccessService.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class YearResultServiceTest {

	@Autowired private org.springframework.transaction.PlatformTransactionManager transactionManager;
	@Autowired private AdmissionFeeGate admissionFeeGate;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private CampusRepository campusRepository;
	@Autowired private AcademicYearRepository academicYearRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private GradeLevelRepository gradeLevelRepository;
	@Autowired private SchoolClassRepository schoolClassRepository;
	@Autowired private SectionRepository sectionRepository;
	@Autowired private SubjectRepository subjectRepository;
	@Autowired private ExamRepository examRepository;
	@Autowired private ExamScheduleRepository examScheduleRepository;
	@Autowired private GradingScaleRepository gradingScaleRepository;
	@Autowired private GradingScaleBandRepository gradingScaleBandRepository;
	@Autowired private MarksEntryRepository marksEntryRepository;
	@Autowired private MarksEntryRegisterRepository marksEntryRegisterRepository;
	@Autowired private ReportCardRepository reportCardRepository;
	@Autowired private ExaminationSettingsRepository examinationSettingsRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private CustomFieldDefinitionRepository customFieldDefinitionRepository;
	@Autowired private StudentRepository studentRepository;
	@Autowired private StudentEnrollmentRepository studentEnrollmentRepository;
	@Autowired private StudentDocumentRepository studentDocumentRepository;
	@Autowired private StudentExitRepository studentExitRepository;
	@Autowired private StudentIdGenerator studentIdGenerator;
	@Autowired private YearResultRepository yearResultRepository;
	@Autowired private SectionResultLockRepository lockRepository;

	private ExaminationService examinationService;
	private YearResultService yearResultService;
	private StudentService studentService;
	private int nextRollNumber = 1;

	@BeforeEach
	void setUp() {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		examinationService = new ExaminationService(examRepository, examScheduleRepository, gradingScaleRepository,
				gradingScaleBandRepository, marksEntryRepository, marksEntryRegisterRepository, reportCardRepository,
				examinationSettingsRepository, audit, admissionFeeGate, new ResultLockGuard(lockRepository));
		YearResultService target = new YearResultService(yearResultRepository, lockRepository, reportCardRepository,
				studentEnrollmentRepository, sectionRepository, gradeLevelRepository, audit);
		// finalise takes a pessimistic row lock, which needs the @Transactional boundary the plain constructor would skip.
		org.springframework.aop.framework.ProxyFactory proxyFactory = new org.springframework.aop.framework.ProxyFactory(target);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new org.springframework.transaction.interceptor.TransactionInterceptor(transactionManager,
				new org.springframework.transaction.annotation.AnnotationTransactionAttributeSource()));
		yearResultService = (YearResultService) proxyFactory.getProxy();
		studentService = new StudentService(studentRepository, studentEnrollmentRepository, studentDocumentRepository,
				studentExitRepository, sectionRepository, gradeLevelRepository, null, null, studentIdGenerator, audit,
				new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private record Fixture(AcademicYear year, Section section, ExamSchedule schedule, GradingScale scale, Exam exam,
			StudentEnrollment passer, StudentEnrollment failer, StudentEnrollment noCard) {
	}

	/** Three students in one section: one passes the FINAL exam (published), one fails it (published), one has no card. */
	private Fixture fixture(String slug, boolean higherGradeExists) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", slug));
		TenantContext.set(organisation.getId(), 7L);
		AcademicYear year = academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		if (higherGradeExists) {
			gradeLevelRepository.save(new GradeLevel("Grade 6", 6, null));
		}
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(year, campus, grade5, null));
		Section section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Subject maths = subjectRepository.save(new Subject("Mathematics", "MATH"));

		StudentEnrollment passer = admitAndEnroll(year, section, "Meera", "ADM-" + slug + "-1");
		StudentEnrollment failer = admitAndEnroll(year, section, "Isha", "ADM-" + slug + "-2");
		StudentEnrollment noCard = admitAndEnroll(year, section, "Ravi", "ADM-" + slug + "-3");

		Exam exam = examinationService.createExam(year, "Annual", ExamType.FINAL);
		ExamSchedule schedule = examinationService.addSchedule(exam, schoolClass, maths, LocalDate.of(2026, 3, 1), 100.0, 35.0);
		GradingScale scale = examinationService.createGradingScale("Std", true, List.of(
				new BandInput("A", 60.0, "Good"), new BandInput("F", 0.0, "Fail")));

		examinationService.enterMarks(schedule, List.of(new MarkInput(passer, 80.0, false, null), new MarkInput(failer, 10.0, false, null)));
		examinationService.submitMarksRegister(schedule);
		examinationService.approveMarksRegister(schedule);
		examinationService.publishReportCard(exam, passer, scale);
		examinationService.publishReportCard(exam, failer, scale);
		return new Fixture(year, section, schedule, scale, exam, passer, failer, noCard);
	}

	private StudentEnrollment admitAndEnroll(AcademicYear year, Section section, String firstName, String admissionNumber) {
		Person person = personRepository.save(new Person(firstName, "Test"));
		Student student = studentService.admit(person, admissionNumber, LocalDate.of(2025, 5, 1), null, null, null, null, null, null,
				"Indian", null, null, null, null);
		return studentService.enroll(student, year, section, nextRollNumber++, LocalDate.of(2025, 6, 1));
	}

	private Map<Long, YearResult> byEnrollment(YearResultService.SectionResults results) {
		return results.results().stream().collect(Collectors.toMap(YearResult::getEnrollmentId, Function.identity()));
	}

	@Test
	void computeGivesPromotedDetainedAndNeedsReview() {
		Fixture f = fixture("compute", true);

		Map<Long, YearResult> rows = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId()));

		assertThat(rows).hasSize(3);
		assertThat(rows.get(f.passer().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.PROMOTED);
		assertThat(rows.get(f.failer().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.DETAINED);
		assertThat(rows.get(f.noCard().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.NEEDS_REVIEW);
	}

	@Test
	void aPassInTheLastGradeIsCompleted() {
		Fixture f = fixture("last-grade", false);

		Map<Long, YearResult> rows = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId()));

		assertThat(rows.get(f.passer().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.COMPLETED);
		assertThat(rows.get(f.failer().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.DETAINED);
	}

	@Test
	void recomputeKeepsAnOverrideAndDoesNotDuplicateRows() {
		Fixture f = fixture("recompute", true);
		YearResult noCard = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId())).get(f.noCard().getId());
		yearResultService.override(noCard.getId(), YearResultOutcome.PROMOTED, "Medical leave, teacher decision");

		Map<Long, YearResult> rows = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId()));

		assertThat(rows).hasSize(3);
		assertThat(yearResultRepository.count()).isEqualTo(3);
		assertThat(rows.get(f.noCard().getId()).getComputedOutcome()).isEqualTo(YearResultOutcome.NEEDS_REVIEW);
		assertThat(rows.get(f.noCard().getId()).getEffectiveOutcome()).isEqualTo(YearResultOutcome.PROMOTED);
	}

	@Test
	void overrideNeedsAReason() {
		Fixture f = fixture("override", true);
		YearResult row = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId())).get(f.failer().getId());

		assertThatThrownBy(() -> yearResultService.override(row.getId(), YearResultOutcome.PROMOTED, "  "))
				.isInstanceOf(InvalidRequestException.class);
		YearResult saved = yearResultService.override(row.getId(), YearResultOutcome.PROMOTED, "Grace marks approved");

		assertThat(saved.getEffectiveOutcome()).isEqualTo(YearResultOutcome.PROMOTED);
		assertThat(saved.getOverrideReason()).isEqualTo("Grace marks approved");
		assertThat(saved.getOverrideByUserId()).isEqualTo(7L);
	}

	@Test
	void finaliseIsBlockedWhileAnyStudentNeedsReviewAndWithNoRows() {
		Fixture f = fixture("finalise-blocked", true);

		assertThatThrownBy(() -> yearResultService.finalise(f.section().getId(), f.year().getId()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("compute");
		yearResultService.compute(f.section().getId(), f.year().getId());
		assertThatThrownBy(() -> yearResultService.finalise(f.section().getId(), f.year().getId()))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("no final result");
		assertThat(yearResultService.isLocked(f.section().getId(), f.year().getId())).isFalse();
	}

	@Test
	void finalisingLocksMarksAndPublishingUntilUnfinalisedWithAReason() {
		Fixture f = fixture("lock", true);
		YearResult noCard = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId())).get(f.noCard().getId());
		yearResultService.override(noCard.getId(), YearResultOutcome.DETAINED, "Absent all year");
		MarksEntry passerMarks = marksEntryRepository.findByExamScheduleIdAndStudentEnrollmentId(f.schedule().getId(), f.passer().getId()).orElseThrow();

		SectionResultLock lock = yearResultService.finalise(f.section().getId(), f.year().getId());

		assertThat(lock.getStatus()).isEqualTo(SectionResultLockStatus.FINALISED);
		assertThat(yearResultService.isLocked(f.section().getId(), f.year().getId())).isTrue();
		assertThatThrownBy(() -> examinationService.enterMarks(f.schedule(), List.of(new MarkInput(f.noCard(), 50.0, false, null))))
				.isInstanceOf(ResultsFinalisedException.class).hasMessageContaining("are finalised for this year");
		assertThatThrownBy(() -> examinationService.publishReportCard(f.exam(), f.noCard(), f.scale()))
				.isInstanceOf(ResultsFinalisedException.class);
		assertThatThrownBy(() -> examinationService.correctMarksAfterPublish(passerMarks, 90.0, false, null))
				.isInstanceOf(ResultsFinalisedException.class);
		assertThatThrownBy(() -> yearResultService.compute(f.section().getId(), f.year().getId()))
				.isInstanceOf(ResultsFinalisedException.class);
		assertThatThrownBy(() -> yearResultService.override(noCard.getId(), YearResultOutcome.PROMOTED, "changed mind"))
				.isInstanceOf(ResultsFinalisedException.class);
		assertThatThrownBy(() -> yearResultService.unfinalise(f.section().getId(), f.year().getId(), " "))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(yearResultService.isLocked(f.section().getId(), f.year().getId())).isTrue();

		SectionResultLock reopened = yearResultService.unfinalise(f.section().getId(), f.year().getId(), "Marks error found");

		assertThat(reopened.getStatus()).isEqualTo(SectionResultLockStatus.REOPENED);
		assertThat(reopened.getReopenReason()).isEqualTo("Marks error found");
		assertThat(yearResultService.isLocked(f.section().getId(), f.year().getId())).isFalse();
		assertThatCode(() -> examinationService.correctMarksAfterPublish(passerMarks, 90.0, false, null)).doesNotThrowAnyException();
		assertThatCode(() -> yearResultService.finalise(f.section().getId(), f.year().getId())).doesNotThrowAnyException();
	}

	@Test
	void finaliseRefusesWhenEnrolmentsChangedSinceComputeAndComputeFixesIt() {
		Fixture f = fixture("sync", true);
		YearResultService.SectionResults computed = yearResultService.compute(f.section().getId(), f.year().getId());
		yearResultService.override(byEnrollment(computed).get(f.noCard().getId()).getId(), YearResultOutcome.DETAINED, "Absent all year");

		StudentEnrollment lateJoiner = admitAndEnroll(f.year(), f.section(), "Late", "ADM-sync-late");
		assertThatThrownBy(() -> yearResultService.finalise(f.section().getId(), f.year().getId()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("changed since the results were computed")
				.hasMessageContaining("no result yet");

		StudentEnrollment leaver = studentEnrollmentRepository.findById(f.failer().getId()).orElseThrow();
		leaver.close(com.operion.student.StudentEnrollmentStatus.WITHDRAWN, LocalDate.of(2026, 1, 10));
		studentEnrollmentRepository.save(leaver);
		assertThatThrownBy(() -> yearResultService.finalise(f.section().getId(), f.year().getId()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("no longer enrolled");
		assertThat(yearResultService.isLocked(f.section().getId(), f.year().getId())).isFalse();

		YearResultService.SectionResults recomputed = yearResultService.compute(f.section().getId(), f.year().getId());
		assertThat(byEnrollment(recomputed)).containsOnlyKeys(f.passer().getId(), f.noCard().getId(), lateJoiner.getId());
		assertThat(yearResultRepository.findBySectionIdAndAcademicYearId(f.section().getId(), f.year().getId())).hasSize(3);
	}

	@Test
	void aSecondFinaliseIsAConflict() {
		Fixture f = fixture("twice", true);
		YearResult noCard = byEnrollment(yearResultService.compute(f.section().getId(), f.year().getId())).get(f.noCard().getId());
		yearResultService.override(noCard.getId(), YearResultOutcome.DETAINED, "Absent all year");
		yearResultService.finalise(f.section().getId(), f.year().getId());

		assertThatThrownBy(() -> yearResultService.finalise(f.section().getId(), f.year().getId()))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("finalised");
	}
}
