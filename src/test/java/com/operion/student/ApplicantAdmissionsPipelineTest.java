package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.Map;

import com.operion.common.InvalidRequestException;
import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.GradeLevelStatus;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.ClientIpResolver;
import com.operion.common.TenantContext;
import com.operion.common.TooManyRequestsException;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.student.api.PublicAdmissionInquiryController;
import com.operion.student.api.SubmitAdmissionInquiryRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** #217-#219: applicant review pipeline transitions, public inquiry submission, status counts. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ApplicantAdmissionsPipelineTest {

	@Autowired
	private com.operion.organisation.AcademicYearRepository academicYearRepository;
	@Autowired
	private com.operion.academic.SectionRepository sectionRepository;
	@Autowired
	private StudentEnrollmentRepository enrollmentRepository;
	@Autowired
	private ApplicantAssessmentRepository assessmentRepository;
	@Autowired
	private AdmissionSettingsRepository settingsRepository;
	@Autowired
	private OrganisationRepository organisationRepository;
	@Autowired
	private PersonRepository personRepository;
	@Autowired
	private ApplicantRepository applicantRepository;
	@Autowired
	private ApplicantDocumentRepository applicantDocumentRepository;
	@Autowired
	private GradeLevelRepository gradeLevelRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired
	private ApplicantStageHistoryRepository historyRepository;
	@Autowired
	private PlatformTransactionManager transactionManager;

	private TransactionTemplate tx;
	private ApplicantService applicantService;
	private ApplicantInquiryService inquiryService;
	private PublicAdmissionInquiryController controller;

	@BeforeEach
	void setUp() {
		applicantService = ApplicantServiceTestFactory.buildTransactional(applicantRepository, null, applicantDocumentRepository,
				new AuditLogService(auditLogRepository, new ObjectMapper()), null, historyRepository,
				academicYearRepository, sectionRepository, enrollmentRepository, assessmentRepository, settingsRepository, transactionManager);
		tx = new TransactionTemplate(transactionManager);
		inquiryService = new ApplicantInquiryService(personRepository, applicantRepository, gradeLevelRepository);
		controller = new PublicAdmissionInquiryController(organisationRepository, gradeLevelRepository, inquiryService,
				new InquiryRateLimiter(), new ClientIpResolver(""));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private Organisation org(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("School", "School Trust", slug));
		TenantContext.set(organisation.getId(), null);
		return organisation;
	}

	private Applicant newApplicant() {
		return inquiryService.submit("Asha", "Rao", LocalDate.of(2018, 4, 2), "F", null, "Mr Rao", "9999999999", null, null);
	}

	private Applicant start(Applicant a) {
		return tx.execute(s -> applicantService.startReview(a));
	}

	private Applicant rej(Applicant a, String reason) {
		return tx.execute(s -> applicantService.reject(a, reason));
	}

	private Applicant move(Applicant a, ApplicantStatus to, String reason) {
		return tx.execute(s -> applicantService.transition(a, to, reason, "n"));
	}

	private ApplicantStatus statusOf(Applicant applicant) {
		return applicantRepository.findById(applicant.getId()).orElseThrow().getStatus();
	}

	@Test
	void legalTransitionsPersist() {
		org("pipe-legal");
		Applicant a = newApplicant();
		start(a);
		assertThat(statusOf(a)).isEqualTo(ApplicantStatus.APPLICATION);
		rej(a, "No seats");
		Applicant reloaded = applicantRepository.findById(a.getId()).orElseThrow();
		assertThat(reloaded.getStatus()).isEqualTo(ApplicantStatus.REJECTED);
		assertThat(reloaded.getRejectionReason()).isEqualTo("No seats");
		assertThat(reloaded.getReviewedAt()).isNotNull();

		Applicant direct = newApplicant();
		rej(direct, "Out of catchment");
		assertThat(statusOf(direct)).isEqualTo(ApplicantStatus.REJECTED);
	}

	@Test
	void illegalTransitionsAreRejected() {
		org("pipe-illegal");
		Applicant reviewing = newApplicant();
		start(reviewing);
		assertThatThrownBy(() -> start(reviewing)).isInstanceOf(IllegalStateException.class);
		assertThat(statusOf(reviewing)).isEqualTo(ApplicantStatus.APPLICATION);

		Applicant rejected = newApplicant();
		assertThatThrownBy(() -> rej(rejected, " ")).isInstanceOf(IllegalStateException.class);
		assertThat(statusOf(rejected)).isEqualTo(ApplicantStatus.ENQUIRY);
		rej(rejected, "reason");
		assertThatThrownBy(() -> start(rejected)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> rej(rejected, "again")).isInstanceOf(IllegalStateException.class);
		assertThat(statusOf(rejected)).isEqualTo(ApplicantStatus.REJECTED);
	}

	@Test
	void publicSubmitCreatesTenantScopedApplicantAndHoneypotStoresNothing() {
		Organisation a = org("pipe-public-a");
		GradeLevel grade = gradeLevelRepository.save(new GradeLevel("Grade 1", 1, null));
		SubmitAdmissionInquiryRequest request = new SubmitAdmissionInquiryRequest("Asha", "Rao", LocalDate.of(2018, 4, 2), "F",
				grade.getId(), "Mr Rao", "9999999999", "rao@example.com", "hi", null);
		TenantContext.clear();

		Map<String, Long> created = controller.submit("pipe-public-a", request, new MockHttpServletRequest());
		assertThat(created.get("id")).isNotNull();

		SubmitAdmissionInquiryRequest bot = new SubmitAdmissionInquiryRequest("Bot", "Bot", LocalDate.of(2018, 4, 2), null, null,
				"B", "1", null, null, "http://spam");
		controller.submit("pipe-public-a", bot, new MockHttpServletRequest());

		TenantContext.set(a.getId(), null);
		assertThat(applicantRepository.count()).isEqualTo(1);
		Applicant stored = applicantRepository.findById(created.get("id")).orElseThrow();
		assertThat(stored.getStatus()).isEqualTo(ApplicantStatus.ENQUIRY);
		assertThat(stored.getOrganisationId()).isEqualTo(a.getId());
		assertThat(stored.getDesiredGrade().getName()).isEqualTo("Grade 1");
		assertThat(stored.getGuardianName()).isEqualTo("Mr Rao");

		Organisation b = org("pipe-public-b");
		assertThat(applicantRepository.count()).isZero();
		assertThat(b.getId()).isNotEqualTo(a.getId());
	}

	@Test
	void unknownSlugIsNotFoundAndFormOptionsListOnlyActiveGrades() {
		assertThatThrownBy(() -> controller.formOptions("nope-slug", new MockHttpServletRequest())).isInstanceOf(IllegalArgumentException.class);

		org("pipe-options");
		gradeLevelRepository.save(new GradeLevel("Grade 1", 1, null));
		GradeLevel inactive = gradeLevelRepository.save(new GradeLevel("Grade 2", 2, null));
		inactive.changeStatus(GradeLevelStatus.INACTIVE);
		gradeLevelRepository.save(inactive);
		TenantContext.clear();

		var options = controller.formOptions("pipe-options", new MockHttpServletRequest());
		assertThat(options.organisationName()).isEqualTo("School");
		assertThat(options.grades()).extracting(g -> g.name()).containsExactly("Grade 1");
	}

	@Test
	void rateLimitKicksInAfterTenSubmissions() {
		org("pipe-rate");
		TenantContext.clear();
		SubmitAdmissionInquiryRequest request = new SubmitAdmissionInquiryRequest("A", "B", LocalDate.of(2018, 4, 2), null, null,
				"G", "1", null, null, null);
		for (int i = 0; i < 10; i++) {
			controller.submit("pipe-rate", request, new MockHttpServletRequest());
		}
		assertThatThrownBy(() -> controller.submit("pipe-rate", request, new MockHttpServletRequest()))
				.isInstanceOf(TooManyRequestsException.class);
	}

	@Test
	void statusCountsAndDocumentChecklist() {
		org("pipe-counts");
		Applicant one = newApplicant();
		Applicant two = newApplicant();
		newApplicant();
		start(one);
		rej(two, "x");

		assertThat(applicantService.statusCounts()).containsEntry("ALL", 3L).containsEntry("ENQUIRY", 1L)
				.containsEntry("APPLICATION", 1L).containsEntry("CONVERTED", 0L).containsEntry("REJECTED", 1L);

		assertThat(applicantService.documents(one.getId())).hasSize(5).containsEntry("PHOTO", false);
		applicantService.updateDocuments(one, Map.of("PHOTO", true, "ADDRESS_PROOF", true));
		applicantService.updateDocuments(one, Map.of("PHOTO", false));
		Map<String, Boolean> docs = applicantService.documents(one.getId());
		assertThat(docs).containsEntry("PHOTO", false).containsEntry("ADDRESS_PROOF", true);
		assertThat(applicantDocumentRepository.findByApplicantId(one.getId())).hasSize(2);
		assertThatThrownBy(() -> applicantService.updateDocuments(one, Map.of("BOGUS", true)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void documentChecklistIsRefusedOnClosedApplicantsAndKeepsConcurrentStatusChange() {
		org("pipe-doc-lock");
		Applicant closed = newApplicant();
		rej(closed, "x");
		assertThatThrownBy(() -> tx.execute(s -> applicantService.updateDocuments(closed, Map.of("PHOTO", true))))
				.isInstanceOf(IllegalStateException.class);

		Applicant stale = newApplicant();
		start(stale);
		// The stale snapshot still says APPLICATION; the row has since moved on.
		move(stale, ApplicantStatus.WAITLISTED, "full");
		tx.execute(s -> applicantService.updateDocuments(stale, Map.of("PHOTO", true)));
		assertThat(statusOf(stale)).isEqualTo(ApplicantStatus.WAITLISTED);
		assertThat(applicantService.documents(stale.getId())).containsEntry("PHOTO", true);
	}

	@Test
	void allowedMovesSucceedAndWriteHistoryAndAudit() {
		org("pipe-moves");
		Applicant a = newApplicant();
		move(a, ApplicantStatus.APPLICATION, null);
		move(a, ApplicantStatus.ASSESSMENT, null);
		move(a, ApplicantStatus.OFFERED, null);
		move(a, ApplicantStatus.WAITLISTED, "full");
		move(a, ApplicantStatus.OFFERED, null);
		move(a, ApplicantStatus.WITHDRAWN, "moved city");
		assertThat(statusOf(a)).isEqualTo(ApplicantStatus.WITHDRAWN);
		var history = applicantService.history(a.getId());
		assertThat(history).hasSize(6);
		assertThat(history.get(0).getFromStatus()).isEqualTo(ApplicantStatus.ENQUIRY);
		assertThat(history.get(5).getToStatus()).isEqualTo(ApplicantStatus.WITHDRAWN);
		assertThat(history.get(5).getReason()).isEqualTo("moved city");
		assertThat(auditLogRepository.findAll()).filteredOn(l -> "APPLICANT_STAGE_CHANGED".equals(l.getAction())
				&& "Applicant".equals(l.getEntityType()) && a.getId().equals(l.getEntityId())).hasSize(6);

		Applicant direct = newApplicant();
		move(direct, ApplicantStatus.APPLICATION, null);
		move(direct, ApplicantStatus.OFFERED, null);
		assertThat(statusOf(direct)).isEqualTo(ApplicantStatus.OFFERED);
	}

	@Test
	void disallowedMovesAreRejected() {
		org("pipe-bad-moves");
		Applicant a = newApplicant();
		assertThatThrownBy(() -> move(a, ApplicantStatus.OFFERED, null)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> move(a, ApplicantStatus.CONVERTED, null)).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> move(a, ApplicantStatus.ASSESSMENT, null)).isInstanceOf(IllegalStateException.class);
		move(a, ApplicantStatus.APPLICATION, null);
		assertThatThrownBy(() -> move(a, ApplicantStatus.ENQUIRY, null)).isInstanceOf(IllegalStateException.class);
		move(a, ApplicantStatus.WAITLISTED, null);
		assertThatThrownBy(() -> move(a, ApplicantStatus.APPLICATION, null)).isInstanceOf(IllegalStateException.class);
		assertThat(applicantService.history(a.getId())).hasSize(2);
	}

	@Test
	void rejectAndWithdrawNeedAReason() {
		org("pipe-reason");
		Applicant a = newApplicant();
		assertThatThrownBy(() -> move(a, ApplicantStatus.REJECTED, " ")).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> move(a, ApplicantStatus.WITHDRAWN, null)).isInstanceOf(IllegalStateException.class);
		assertThat(statusOf(a)).isEqualTo(ApplicantStatus.ENQUIRY);
		assertThat(applicantService.history(a.getId())).isEmpty();
		move(a, ApplicantStatus.REJECTED, "no seats");
		assertThatThrownBy(() -> move(a, ApplicantStatus.WAITLISTED, null)).isInstanceOf(IllegalStateException.class);
	}

	@Test
	void convertRequiresOffered() {
		org("pipe-convert");
		Applicant a = newApplicant();
		assertThatThrownBy(() -> applicantService.convert(a, "ADM-1", LocalDate.now(), null, null, null, null, null, null,
				null, null, null, null, null)).isInstanceOf(IllegalStateException.class);
		assertThat(statusOf(a)).isEqualTo(ApplicantStatus.ENQUIRY);
	}

	@Test
	void aliasesMapToTransitions() {
		org("pipe-alias");
		Applicant a = newApplicant();
		start(a);
		assertThat(applicantService.history(a.getId())).extracting(h -> h.getToStatus()).containsExactly(ApplicantStatus.APPLICATION);
		rej(a, "nope");
		assertThat(applicantService.history(a.getId())).hasSize(2);
		assertThat(newApplicant().getStatus()).isEqualTo(ApplicantStatus.ENQUIRY);
	}
}
