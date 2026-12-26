package com.operion.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.SectionRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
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
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

/** Admissions pipeline batch A2: follow-up log and the per-(grade, year) waitlist. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ApplicantFollowUpAndWaitlistTest {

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
	private AcademicYearRepository academicYearRepository;
	@Autowired
	private SectionRepository sectionRepository;
	@Autowired
	private StudentEnrollmentRepository enrollmentRepository;
	@Autowired
	private AuditLogRepository auditLogRepository;
	@Autowired
	private ApplicantStageHistoryRepository historyRepository;
	@Autowired
	private ApplicantFollowUpRepository followUpRepository;
	@Autowired
	private PlatformTransactionManager transactionManager;

	private final com.operion.authorization.OrganisationMembershipRepository membershipRepository = org.mockito.Mockito
			.mock(com.operion.authorization.OrganisationMembershipRepository.class);
	private TransactionTemplate tx;
	private ApplicantService applicantService;
	private ApplicantInquiryService inquiryService;
	private ApplicantFollowUpService followUpService;
	private ApplicantWaitlistService waitlistService;
	private GradeLevel grade1;
	private GradeLevel grade2;
	private AcademicYear year1;
	private AcademicYear year2;

	@BeforeEach
	void setUp() {
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		applicantService = ApplicantServiceTestFactory.buildTransactional(applicantRepository, null, applicantDocumentRepository,
				audit, null, historyRepository, academicYearRepository, sectionRepository, enrollmentRepository,
				assessmentRepository, settingsRepository, transactionManager);
		waitlistService = new ApplicantWaitlistService(applicantRepository, academicYearRepository, sectionRepository,
				enrollmentRepository, audit);
		followUpService = new ApplicantFollowUpService(applicantRepository, followUpRepository, audit,
				membershipRepository);
		var activeMember = org.mockito.Mockito.mock(com.operion.authorization.OrganisationMembership.class);
		org.mockito.Mockito.when(activeMember.getStatus()).thenReturn(com.operion.authorization.MembershipStatus.ACTIVE);
		for (long uid : new long[] { 1L, 2L, 7L }) {
			org.mockito.Mockito.when(membershipRepository.findByUserId(uid)).thenReturn(List.of(activeMember));
		}
		inquiryService = new ApplicantInquiryService(personRepository, applicantRepository, gradeLevelRepository);
		tx = new TransactionTemplate(transactionManager);
	}

	@AfterEach
	void clearTenant() {
		// the audit table is shared with tests that count rows across tenants
		auditLogRepository.deleteAll();
		TenantContext.clear();
	}

	private void org(String slug) {
		Organisation organisation = organisationRepository.save(new Organisation("School", "School Trust", slug));
		TenantContext.set(organisation.getId(), null);
		grade1 = gradeLevelRepository.save(new GradeLevel("Grade 1", 1, null));
		grade2 = gradeLevelRepository.save(new GradeLevel("Grade 2", 2, null));
		year1 = academicYearRepository.save(new AcademicYear("2026", LocalDate.of(2026, 4, 1), LocalDate.of(2027, 3, 31)));
		year2 = academicYearRepository.save(new AcademicYear("2027", LocalDate.of(2027, 4, 1), LocalDate.of(2028, 3, 31)));
	}

	private Applicant applicant(GradeLevel grade, AcademicYear year) {
		Applicant a = inquiryService.submit("Asha", "Rao", LocalDate.of(2018, 4, 2), "F", grade.getId(), "Mr Rao",
				"9999999999", null, null);
		if (year != null) {
			a.assignTargetAcademicYear(year.getId());
			a = applicantRepository.save(a);
		}
		return a;
	}

	private Applicant move(Applicant a, ApplicantStatus to) {
		String reason = to == ApplicantStatus.REJECTED || to == ApplicantStatus.WITHDRAWN ? "why" : null;
		return tx.execute(s -> applicantService.transition(a, to, reason, null));
	}

	private Integer position(Applicant a) {
		return applicantRepository.findById(a.getId()).orElseThrow().getWaitlistPosition();
	}

	private Applicant log(Applicant a, LocalDate date, LocalDate next, Long owner) {
		tx.executeWithoutResult(s -> followUpService.log(a.getId(), date, FollowUpChannel.CALL, "spoke", "interested",
				next, owner));
		return applicantRepository.findById(a.getId()).orElseThrow();
	}

	@Test
	void followUpWithNonMemberOwnerIsRejected() {
		org("fu-nonmember");
		Applicant a = applicant(grade1, null);
		assertThatThrownBy(() -> log(a, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 8), 999L))
				.hasMessageContaining("not a member of this organisation");
	}

	@Test
	void loggingFollowUpUpdatesNextDateAndOwner() {
		org("fu-log");
		Applicant a = applicant(grade1, null);
		Applicant after = log(a, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 8), 7L);
		assertThat(after.getNextFollowUpDate()).isEqualTo(LocalDate.of(2026, 5, 8));
		assertThat(after.getFollowUpOwnerId()).isEqualTo(7L);
		assertThat(followUpService.list(a.getId())).hasSize(1);
		assertThat(auditLogRepository.findAll()).anyMatch(l -> "APPLICANT_FOLLOW_UP_LOGGED".equals(l.getAction()));

		Applicant cleared = log(a, LocalDate.of(2026, 5, 8), null, null);
		assertThat(cleared.getNextFollowUpDate()).isNull();
		assertThat(cleared.getFollowUpOwnerId()).isNull();
		assertThat(followUpService.list(a.getId())).hasSize(2);
	}

	@Test
	void followUpBlockedOnClosedApplicants() {
		org("fu-closed");
		Applicant rejected = applicant(grade1, null);
		move(rejected, ApplicantStatus.REJECTED);
		Applicant withdrawn = applicant(grade1, null);
		move(withdrawn, ApplicantStatus.WITHDRAWN);
		assertThatThrownBy(() -> log(rejected, LocalDate.of(2026, 5, 1), null, null))
				.isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> log(withdrawn, LocalDate.of(2026, 5, 1), null, null))
				.isInstanceOf(IllegalStateException.class);
		assertThat(followUpService.list(rejected.getId())).isEmpty();
	}

	@Test
	void dueListFiltersByDateOwnerAndOpenStatus() {
		org("fu-due");
		Applicant early = applicant(grade1, null);
		Applicant late = applicant(grade1, null);
		Applicant future = applicant(grade1, null);
		Applicant closed = applicant(grade1, null);
		log(late, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 10), 2L);
		log(early, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 5), 1L);
		log(future, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 6, 1), 1L);
		log(closed, LocalDate.of(2026, 5, 1), LocalDate.of(2026, 5, 2), 1L);
		move(closed, ApplicantStatus.REJECTED);

		List<Applicant> due = followUpService.due(LocalDate.of(2026, 5, 10), null);
		assertThat(due).extracting(Applicant::getId).containsExactly(early.getId(), late.getId());
		assertThat(followUpService.due(LocalDate.of(2026, 5, 10), 2L)).extracting(Applicant::getId)
				.containsExactly(late.getId());
	}

	@Test
	void waitlistPositionsAssignedInOrderPerGradeAndYear() {
		org("wl-assign");
		Applicant a = applicant(grade1, year1);
		Applicant b = applicant(grade1, year1);
		Applicant otherGrade = applicant(grade2, year1);
		Applicant otherYear = applicant(grade1, year2);
		move(a, ApplicantStatus.WAITLISTED);
		move(b, ApplicantStatus.WAITLISTED);
		move(otherGrade, ApplicantStatus.WAITLISTED);
		move(otherYear, ApplicantStatus.WAITLISTED);
		assertThat(position(a)).isEqualTo(1);
		assertThat(position(b)).isEqualTo(2);
		assertThat(position(otherGrade)).isEqualTo(1);
		assertThat(position(otherYear)).isEqualTo(1);
	}

	@Test
	void nullTargetYearUsesCurrentYear() {
		org("wl-current");
		year1.markCurrent();
		academicYearRepository.save(year1);
		Applicant implicit = applicant(grade1, null);
		Applicant explicit = applicant(grade1, year1);
		move(implicit, ApplicantStatus.WAITLISTED);
		move(explicit, ApplicantStatus.WAITLISTED);
		assertThat(position(implicit)).isEqualTo(1);
		assertThat(position(explicit)).isEqualTo(2);
		assertThat(waitlistService.list(grade1.getId(), null).entries()).extracting(Applicant::getId)
				.containsExactly(implicit.getId(), explicit.getId());
	}

	@Test
	void leavingWaitlistClearsPositionAndRenumbers() {
		org("wl-leave");
		Applicant a = applicant(grade1, year1);
		Applicant b = applicant(grade1, year1);
		Applicant c = applicant(grade1, year1);
		move(a, ApplicantStatus.WAITLISTED);
		move(b, ApplicantStatus.WAITLISTED);
		move(c, ApplicantStatus.WAITLISTED);
		move(a, ApplicantStatus.OFFERED);
		assertThat(position(a)).isNull();
		assertThat(position(b)).isEqualTo(1);
		assertThat(position(c)).isEqualTo(2);
		move(b, ApplicantStatus.REJECTED);
		assertThat(position(b)).isNull();
		assertThat(position(c)).isEqualTo(1);
	}

	@Test
	void reorderMovesWithinQueue() {
		org("wl-reorder");
		Applicant a = applicant(grade1, year1);
		Applicant b = applicant(grade1, year1);
		Applicant c = applicant(grade1, year1);
		move(a, ApplicantStatus.WAITLISTED);
		move(b, ApplicantStatus.WAITLISTED);
		move(c, ApplicantStatus.WAITLISTED);
		tx.executeWithoutResult(s -> waitlistService.reorder(c.getId(), 1));
		assertThat(position(c)).isEqualTo(1);
		assertThat(position(a)).isEqualTo(2);
		assertThat(position(b)).isEqualTo(3);
		tx.executeWithoutResult(s -> waitlistService.reorder(c.getId(), 3));
		assertThat(position(a)).isEqualTo(1);
		assertThat(position(b)).isEqualTo(2);
		assertThat(position(c)).isEqualTo(3);
		assertThatThrownBy(() -> tx.executeWithoutResult(s -> waitlistService.reorder(c.getId(), 4)))
				.isInstanceOf(RuntimeException.class);
		Applicant notWaitlisted = applicant(grade1, year1);
		assertThatThrownBy(() -> tx.executeWithoutResult(s -> waitlistService.reorder(notWaitlisted.getId(), 1)))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void seatsInfoIsNullWithoutCapacity() {
		org("wl-seats");
		Applicant a = applicant(grade1, year1);
		move(a, ApplicantStatus.WAITLISTED);
		var list = waitlistService.list(grade1.getId(), year1.getId());
		assertThat(list.entries()).hasSize(1);
		assertThat(list.seats().capacity()).isNull();
		assertThat(list.seats().available()).isNull();
	}
}
