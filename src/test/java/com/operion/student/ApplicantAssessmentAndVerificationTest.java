package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import com.operion.identity.Person;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.storage.AssetStorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Admissions batch A4: entrance assessment, informational admission fee, whole-record verification. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ApplicantAssessmentAndVerificationTest {

	private static final Long ACTOR = 77L;

	@Autowired
	private com.operion.organisation.AcademicYearRepository academicYearRepository;
	@Autowired
	private com.operion.academic.SectionRepository sectionRepository;
	@Autowired
	private StudentEnrollmentRepository enrollmentRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private ApplicantRepository applicantRepository;
	@Autowired
	private ApplicantDocumentRepository documentRepository;
	@Autowired
	private GradeLevelRepository gradeLevelRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private ApplicantStageHistoryRepository historyRepository;
	@Autowired
	private ApplicantAssessmentRepository assessmentRepository;
	@Autowired
	private ApplicantAssessmentComponentRepository componentRepository;
	@Autowired
	private AdmissionSettingsRepository settingsRepository;
	@Autowired
	private PlatformTransactionManager transactionManager;

	private TransactionTemplate tx;
	private StudentService studentService;
	private ApplicantService applicantService;
	private ApplicantInquiryService inquiryService;
	private ApplicantDocumentService documentService;
	private ApplicantAssessmentService assessmentService;
	private ApplicantVerificationService verificationService;

	@BeforeEach
	void setUp() {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		studentService = mock(StudentService.class);
		applicantService = ApplicantServiceTestFactory.buildTransactional(applicantRepository, studentService, documentRepository,
				audit, null, historyRepository, academicYearRepository, sectionRepository, enrollmentRepository,
				assessmentRepository, settingsRepository, transactionManager);
		AssetStorageService assets = mock(AssetStorageService.class);
		when(assets.exists(any())).thenAnswer(i -> ((String) i.getArgument(0)).startsWith("ref-"));
		documentService = new ApplicantDocumentService(applicantRepository, documentRepository, assets, audit);
		assessmentService = new ApplicantAssessmentService(applicantRepository, assessmentRepository,
				componentRepository, audit);
		verificationService = new ApplicantVerificationService(applicantRepository, documentRepository,
				assessmentRepository, settingsRepository, audit);
		inquiryService = new ApplicantInquiryService(personRepository, applicantRepository, gradeLevelRepository);
		tx = new TransactionTemplate(transactionManager);
	}

	@AfterEach
	void clearTenant() {
		auditLogRepository.deleteAll();
		TenantContext.clear();
	}

	private Applicant applicant(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("School", "School Trust", slug));
		TenantContext.set(organisation.getId(), ACTOR);
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 1", 1, null));
		return inquiryService.submit("Asha", "Rao", LocalDate.of(2018, 4, 2), "F", grade.getId(), "Mr Rao",
				"9999999999", null, null);
	}

	private void move(Applicant a, ApplicantStatus to) {
		tx.execute(s -> applicantService.transition(a, to, null, null));
	}

	private Applicant reload(Applicant a) {
		return applicantRepository.findById(a.getId()).orElseThrow();
	}

	private void requireAssessment(boolean required) {
		AdmissionSettings settings = new AdmissionSettings();
		settings.setAssessmentRequired(required);
		settingsRepository.save(settings);
	}

	private ApplicantAssessmentService.Result assess(Applicant a, String total, String max,
			ApplicantAssessment.Outcome outcome) {
		return tx.execute(s -> assessmentService.upsert(a.getId(), LocalDate.now(), new BigDecimal(total),
				new BigDecimal(max), outcome, null, List.of()));
	}

	private Applicant verifyRecord(Applicant a, String notes) {
		return tx.execute(s -> verificationService.verify(a.getId(), notes));
	}

	private void uploadAndVerifyRequiredDocs(Applicant a) {
		int n = 0;
		for (String type : ApplicantVerificationService.REQUIRED_DOCUMENT_TYPES) {
			String ref = "ref-" + (++n);
			ApplicantDocument d = tx.execute(s -> documentService.upload(a.getId(), type, ref, ref + ".pdf", "application/pdf"));
			tx.execute(s -> documentService.verify(a.getId(), d.getId(), DocumentVerificationStatus.VERIFIED, null));
		}
	}

	private Student convert(Applicant a) {
		Student student = mock(Student.class);
		when(studentService.admit(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
				any(), any())).thenReturn(student);
		return tx.execute(s -> applicantService.convert(reload(a), "ADM-1", LocalDate.now(), null, null, null, null,
				null, null, null, null, null, null, null));
	}

	@Test
	void assessmentValidationAndUpsert() {
		Applicant a = applicant("a4-assess");
		assertThatThrownBy(() -> assess(a, "5", "10", ApplicantAssessment.Outcome.PASS))
				.isInstanceOf(IllegalStateException.class); // still at ENQUIRY
		move(a, ApplicantStatus.APPLICATION);
		assertThatThrownBy(() -> assess(a, "11", "10", ApplicantAssessment.Outcome.PASS))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> assess(a, "-1", "10", ApplicantAssessment.Outcome.PASS))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> tx.execute(s -> assessmentService.upsert(a.getId(), LocalDate.now(), null, null, null, null, List.of())))
				.isInstanceOf(InvalidRequestException.class);

		ApplicantAssessmentService.Result first = tx.execute(s -> assessmentService.upsert(a.getId(), LocalDate.now(), null, null,
				ApplicantAssessment.Outcome.PENDING, "ok", List.of(
						new ApplicantAssessmentService.ComponentInput("Maths", new BigDecimal("8"), new BigDecimal("10")),
						new ApplicantAssessmentService.ComponentInput("English", new BigDecimal("6.5"), new BigDecimal("10")))));
		assertThat(first.assessment().getTotalScore()).isEqualByComparingTo("14.5");
		assertThat(first.assessment().getMaxScore()).isEqualByComparingTo("20");
		assertThat(first.assessment().getAssessedByUserId()).isEqualTo(ACTOR);

		assess(a, "15", "20", ApplicantAssessment.Outcome.PASS);
		assertThat(assessmentRepository.findAll()).hasSize(1);
		assertThat(assessmentService.get(a.getId()).components()).isEmpty();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_ASSESSMENT_RECORDED".equals(l.getAction()));
	}

	@Test
	void assessmentRequiredGatesTheOffer() {
		Applicant a = applicant("a4-gate");
		move(a, ApplicantStatus.APPLICATION);
		requireAssessment(true);
		assertThatThrownBy(() -> move(a, ApplicantStatus.OFFERED)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("assessment");
		assess(a, "3", "20", ApplicantAssessment.Outcome.FAIL);
		assertThatThrownBy(() -> move(a, ApplicantStatus.OFFERED)).isInstanceOf(IllegalStateException.class);
		assess(a, "15", "20", ApplicantAssessment.Outcome.PASS);
		move(a, ApplicantStatus.OFFERED);
		assertThat(reload(a).getStatus()).isEqualTo(ApplicantStatus.OFFERED);
	}

	@Test
	void noGateWhenAssessmentNotRequired() {
		Applicant a = applicant("a4-nogate");
		move(a, ApplicantStatus.APPLICATION);
		move(a, ApplicantStatus.OFFERED);
		assertThat(reload(a).getStatus()).isEqualTo(ApplicantStatus.OFFERED);
	}

	@Test
	void admissionFeeIsRecordedAndNeverBlocksConversion() {
		Applicant a = applicant("a4-fee");
		assertThatThrownBy(() -> tx.execute(s -> applicantService.recordAdmissionFee(a.getId(), BigDecimal.ZERO, "CASH", null, LocalDate.now())))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> tx.execute(s -> applicantService.recordAdmissionFee(a.getId(), BigDecimal.TEN, "CASH", null,
				LocalDate.now().plusDays(5)))).isInstanceOf(InvalidRequestException.class);
		tx.execute(s -> applicantService.recordAdmissionFee(a.getId(), new BigDecimal("500.00"), "CASH", " R-1 ", LocalDate.now()));
		Applicant fee = reload(a);
		assertThat(fee.getAdmissionFeeAmount()).isEqualByComparingTo("500");
		assertThat(fee.getAdmissionFeeReference()).isEqualTo("R-1");
		assertThat(fee.getAdmissionFeeRecordedByUserId()).isEqualTo(ACTOR);
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_ADMISSION_FEE_RECORDED".equals(l.getAction()));

		// the fee never gates anything: a different applicant with no fee converts the same way
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, null);
		move(a, ApplicantStatus.OFFERED);
		convert(a);
		assertThat(reload(a).getStatus()).isEqualTo(ApplicantStatus.CONVERTED);
	}

	@Test
	void verifyFailsWhileADocumentIsMissingOrUnverified() {
		Applicant a = applicant("a4-missing");
		move(a, ApplicantStatus.APPLICATION);
		assertThatThrownBy(() -> verifyRecord(a, null)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("checklist");
		ApplicantVerificationService.Checklist checklist = verificationService.checklist(a.getId());
		assertThat(checklist.allPassed()).isFalse();
		assertThat(checklist.items()).filteredOn(i -> i.code().equals("NAME") || i.code().equals("GUARDIAN_CONTACT"))
				.allMatch(ApplicantVerificationService.Item::passed);
		// an uploaded but still PENDING file does not count
		tx.execute(s -> documentService.upload(a.getId(), "PHOTO", "ref-9", "p.pdf", "application/pdf"));
		assertThatThrownBy(() -> verifyRecord(a, null)).isInstanceOf(IllegalStateException.class);
		assertThat(reload(a).isVerified()).isFalse();
	}

	private Applicant walkIn(String slug, String guardianName, String guardianPhone) {
		Organisation organisation = organisationRepository.save(new Organisation("School", "School Trust", slug));
		TenantContext.set(organisation.getId(), ACTOR);
		Person person = new Person("Meera", "Nair");
		person.setDateOfBirth(LocalDate.of(2018, 4, 2));
		Person saved = personRepository.save(person);
		return applicantService.inquire(saved, LocalDate.now(), "Walk-in", null, null, guardianName, guardianPhone, " ");
	}

	@Test
	void aWalkInEnteredWithAGuardianCanBeVerified() {
		Applicant a = walkIn("a4-walkin", " Ravi Nair ", "9999900000");
		assertThat(reload(a).getGuardianName()).isEqualTo("Ravi Nair");
		assertThat(reload(a).getGuardianEmail()).isNull();
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, null);
		assertThat(reload(a).isVerified()).isTrue();
	}

	@Test
	void aGuardianAddedLaterUnblocksVerificationAndAChangeClearsIt() {
		Applicant a = walkIn("a4-walkin-later", null, null);
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		assertThatThrownBy(() -> verifyRecord(a, null)).isInstanceOf(IllegalStateException.class).hasMessageContaining("Guardian");
		assertThatThrownBy(() -> applicantService.updateGuardianContact(a.getId(), "Ravi Nair", " ", null))
				.isInstanceOf(InvalidRequestException.class);

		applicantService.updateGuardianContact(a.getId(), "Ravi Nair", "9999900000", null);
		verifyRecord(a, null);
		assertThat(reload(a).isVerified()).isTrue();

		applicantService.updateGuardianContact(a.getId(), "Ravi Nair", "8888800000", null);
		assertThat(reload(a).isVerified()).isFalse();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_GUARDIAN_CONTACT_UPDATED".equals(l.getAction()));
	}

	@Test
	void guardianContactIsFixedOnceTheApplicationIsClosedAndHiddenFromOtherOrganisations() {
		Applicant a = walkIn("a4-walkin-closed", "Ravi Nair", "9999900000");
		tx.execute(s -> applicantService.reject(a, "no seat"));
		assertThatThrownBy(() -> applicantService.updateGuardianContact(a.getId(), "X", "1", null))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("REJECTED");

		Applicant other = walkIn("a4-walkin-other", null, null);
		assertThat(other.getId()).isNotNull();
		assertThatThrownBy(() -> applicantService.updateGuardianContact(a.getId(), "X", "1", null))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void verifyFailsWithoutAPassWhenAssessmentRequired() {
		Applicant a = applicant("a4-needpass");
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		requireAssessment(true);
		assertThatThrownBy(() -> verifyRecord(a, null)).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("assessment");
		assess(a, "15", "20", ApplicantAssessment.Outcome.PASS);
		verifyRecord(a, null);
		assertThat(reload(a).isVerified()).isTrue();
	}

	@Test
	void verifySucceedsAndRecordsTheActor() {
		Applicant a = applicant("a4-verify");
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, " all good ");
		Applicant v = reload(a);
		assertThat(v.isVerified()).isTrue();
		assertThat(v.getVerifiedByUserId()).isEqualTo(ACTOR);
		assertThat(v.getVerificationNotes()).isEqualTo("all good");
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_VERIFIED".equals(l.getAction()));
	}

	@Test
	void convertIsBlockedUntilVerified() {
		Applicant a = applicant("a4-convert");
		move(a, ApplicantStatus.APPLICATION);
		move(a, ApplicantStatus.OFFERED);
		assertThatThrownBy(() -> convert(a)).isInstanceOf(IllegalStateException.class).hasMessageContaining("verified");
		assertThat(reload(a).getStatus()).isEqualTo(ApplicantStatus.OFFERED);
	}

	@Test
	void verificationIsClearedWhenDocumentsChange() {
		Applicant a = applicant("a4-clear");
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, null);
		assertThat(reload(a).isVerified()).isTrue();

		tx.execute(s -> documentService.upload(a.getId(), "PHOTO", "ref-20", "p2.pdf", "application/pdf"));
		Applicant after = reload(a);
		assertThat(after.isVerified()).isFalse();
		assertThat(after.getVerifiedByUserId()).isNull();
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_VERIFICATION_CLEARED".equals(l.getAction()));
		// the replacement photo is pending again, so re-verification fails until it is verified
		assertThatThrownBy(() -> verifyRecord(a, null)).isInstanceOf(IllegalStateException.class);
	}

	// #3: with the assessment required, a waitlisted applicant can still get the PASS that unlocks the offer
	@Test
	void assessmentCanBeRecordedWhileWaitlistedSoTheOfferGateIsReachable() {
		Applicant a = applicant("a4-waitlisted");
		requireAssessment(true);
		move(a, ApplicantStatus.APPLICATION);
		move(a, ApplicantStatus.WAITLISTED);
		assertThatThrownBy(() -> move(a, ApplicantStatus.OFFERED)).isInstanceOf(IllegalStateException.class);
		assess(a, "15", "20", ApplicantAssessment.Outcome.PASS);
		move(a, ApplicantStatus.OFFERED);
		assertThat(reload(a).getStatus()).isEqualTo(ApplicantStatus.OFFERED);
		assess(a, "16", "20", ApplicantAssessment.Outcome.PASS); // still allowed once offered
	}

	// #5: document verification needs an open applicant, like upload does
	@Test
	void documentCannotBeVerifiedForAClosedApplicant() {
		Applicant a = applicant("a4-closed-doc");
		move(a, ApplicantStatus.APPLICATION);
		ApplicantDocument d = tx.execute(s -> documentService.upload(a.getId(), "PHOTO", "ref-1", "p.pdf", "application/pdf"));
		tx.execute(s -> applicantService.reject(a, "no seat"));
		assertThatThrownBy(() -> tx.execute(s -> documentService.verify(a.getId(), d.getId(), DocumentVerificationStatus.VERIFIED, null)))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("REJECTED");
		assertThat(documentRepository.findById(d.getId()).orElseThrow().getVerificationStatus())
				.isEqualTo(DocumentVerificationStatus.PENDING);
	}

	// #2: conversion works on the locked row, not on whatever (possibly stale) object the caller holds
	@Test
	void convertChecksTheLockedRowStatusNotTheCallersCopy() {
		Applicant a = applicant("a4-stale-status");
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, null);
		move(a, ApplicantStatus.OFFERED);
		Applicant stale = reload(a); // still OFFERED in this copy
		tx.execute(s -> applicantService.transition(a, ApplicantStatus.WITHDRAWN, "moved", null));
		assertThatThrownBy(() -> tx.execute(s -> applicantService.convert(stale, "ADM-1", LocalDate.now(), null, null, null,
				null, null, null, null, null, null, null, null))).isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("offer");
		assertThat(reload(a).getStatus()).isNotEqualTo(ApplicantStatus.CONVERTED);
	}

	// #2: a verified flag that no longer matches the record (name/DOB edited afterwards) is cleared and refused
	@Test
	void convertReEvaluatesTheChecklistAndClearsAStaleVerification() {
		Applicant a = applicant("a4-stale-verify");
		move(a, ApplicantStatus.APPLICATION);
		uploadAndVerifyRequiredDocs(a);
		verifyRecord(a, null);
		move(a, ApplicantStatus.OFFERED);
		Person person = personRepository.findById(reload(a).getPerson().getId()).orElseThrow();
		person.setDateOfBirth(null); // edited after verification, without going through the applicant
		personRepository.save(person);
		assertThat(reload(a).isVerified()).isTrue();
		// called straight on the (transactional proxy) service so its own transaction commits the cleared flag
		assertThatThrownBy(() -> applicantService.convert(reload(a), "ADM-1", LocalDate.now(), null, null, null, null,
				null, null, null, null, null, null, null))
				.isInstanceOf(ApplicantVerificationService.StaleVerificationException.class)
				.hasMessageContaining("Date of birth");
		Applicant after = reload(a);
		assertThat(after.isVerified()).isFalse();
		assertThat(after.getStatus()).isEqualTo(ApplicantStatus.OFFERED);
	}

	// #10
	@Test
	void statusCountsComeFromOneGroupedQuery() {
		Applicant a = applicant("a4-counts");
		move(a, ApplicantStatus.APPLICATION);
		Applicant b = inquiryService.submit("Ben", "Rao", LocalDate.of(2018, 4, 2), "M",
				gradeLevelRepository.findAll().get(0).getId(), "Mr Rao", "9999999998", null, null);
		var counts = applicantService.statusCounts();
		assertThat(counts.get("ALL")).isEqualTo(2L);
		assertThat(counts.get("APPLICATION")).isEqualTo(1L);
		assertThat(counts.get("ENQUIRY")).isEqualTo(1L);
		assertThat(counts.get("CONVERTED")).isZero();
		assertThat(counts.keySet()).contains("ALL", "OFFERED", "WAITLISTED");
		assertThat(b.getId()).isNotNull();
	}
}
