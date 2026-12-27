package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.MembershipStatus;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

/** Who may rate whom, and what each side gets to see, with the repositories mocked. */
class AppraisalServiceTest {

	private final AppraisalCycleRepository cycleRepository = mock(AppraisalCycleRepository.class);
	private final TeacherFeedbackRepository feedbackRepository = mock(TeacherFeedbackRepository.class);
	private final TeacherGoalRepository goalRepository = mock(TeacherGoalRepository.class);
	private final TeacherAssignmentRepository assignmentRepository = mock(TeacherAssignmentRepository.class);
	private final PersonRepository personRepository = mock(PersonRepository.class);
	private final KpiService kpiService = mock(KpiService.class);
	private final AuditLogService auditLogService = mock(AuditLogService.class);
	private final StaffProfileRepository staffProfileRepository = mock(StaffProfileRepository.class);
	private final OrganisationMembershipRepository membershipRepository = mock(OrganisationMembershipRepository.class);
	private final CallerPerson callerPerson = mock(CallerPerson.class);
	private final PerformanceOverviewService overviewService = mock(PerformanceOverviewService.class);
	private final AppraisalResultRepository resultRepository = mock(AppraisalResultRepository.class);
	private final AppraisalResultStore resultStore = new AppraisalResultStore(resultRepository, JsonMapper.builder().build());
	private final ManagerRatingPolicy managerPolicy = new ManagerRatingPolicy(staffProfileRepository, membershipRepository, callerPerson);
	private final AppraisalService service = new AppraisalService(cycleRepository, feedbackRepository, goalRepository,
			assignmentRepository, personRepository, staffProfileRepository, kpiService, overviewService, resultStore, managerPolicy,
			auditLogService);

	private final AppraisalCycle cycle = new AppraisalCycle("Term 1", LocalDate.of(2026, 6, 1), LocalDate.of(2026, 9, 30));
	private final Person teacher = person(7, "Anil", "Rao");
	private final Person manager = person(8, "Head", "Teacher");
	private final Person colleague = person(9, "Bela", "Shah");

	private static Person person(long id, String first, String last) {
		Person person = mock(Person.class);
		when(person.getId()).thenReturn(id);
		when(person.getFirstName()).thenReturn(first);
		when(person.getLastName()).thenReturn(last);
		return person;
	}

	@BeforeEach
	void wire() {
		ReflectionTestUtils.setField(cycle, "id", 1L);
		when(cycleRepository.findById(1L)).thenReturn(Optional.of(cycle));
		when(cycleRepository.findWithLockById(1L)).thenReturn(Optional.of(cycle));
		when(resultRepository.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));
		StaffProfile teacherProfile = staff(StaffProfileStatus.ACTIVE);
		StaffProfile managerProfile = staff(StaffProfileStatus.ACTIVE);
		when(managerProfile.getPerson()).thenReturn(manager);
		when(teacherProfile.getReportingManager()).thenReturn(managerProfile);
		when(staffProfileRepository.findByPersonId(7L)).thenReturn(Optional.of(teacherProfile));
		TenantContext.clear();
		when(cycleRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		when(feedbackRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		when(goalRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));
		TeacherAssignment active = mock(TeacherAssignment.class);
		when(active.getStatus()).thenReturn(TeacherAssignmentStatus.ACTIVE);
		when(assignmentRepository.findByTeacherPersonId(7L)).thenReturn(List.of(active));
		when(personRepository.findById(7L)).thenReturn(Optional.of(teacher));
		when(personRepository.findById(8L)).thenReturn(Optional.of(manager));
		when(personRepository.findById(9L)).thenReturn(Optional.of(colleague));
		when(feedbackRepository.findByCycleIdAndTeacherIdAndReviewerId(any(), any(), any())).thenReturn(Optional.empty());
		when(kpiService.selfScorecard(any(), any(), any())).thenReturn(new KpiService.Scorecard(cycle.getStartDate(), cycle.getEndDate(), List.of(), List.of()));
		when(kpiService.scorecardFor(any(), any(), any())).thenReturn(new KpiService.Scorecard(cycle.getStartDate(), cycle.getEndDate(), List.of(), List.of()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private static StaffProfile staff(StaffProfileStatus status) {
		StaffProfile profile = mock(StaffProfile.class);
		when(profile.getStatus()).thenReturn(status);
		return profile;
	}

	@Test
	void ratingYourselfIsAlwaysASelfAppraisal() {
		var view = service.giveFeedback(1L, 7L, 7L, FeedbackSource.MANAGER, 4, "  steady term ");

		assertThat(view.source()).isEqualTo(FeedbackSource.SELF);
		assertThat(view.comment()).isEqualTo("steady term");
	}

	@Test
	void ratingSomeoneElseNeedsAManagerOrPeerSource() {
		assertThat(service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 5, null).source()).isEqualTo(FeedbackSource.MANAGER);
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.SELF, 5, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, null, 5, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void ratingsMustBeOneToFiveAndTheTeacherMustBeActive() {
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.PEER, 6, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.PEER, 0, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.giveFeedback(1L, 9L, 8L, FeedbackSource.PEER, 3, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aClosedCycleTakesNoMoreRatingsOrGoals() {
		cycle.close();

		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.PEER, 3, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.addGoal(1L, 7L, "Improve", null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.closeCycle(1L)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void ratingAgainReplacesTheEarlierRatingInsteadOfAddingOne() {
		TeacherFeedback earlier = new TeacherFeedback(cycle, teacher, manager, FeedbackSource.MANAGER, 2, "weak");
		when(feedbackRepository.findByCycleIdAndTeacherIdAndReviewerId(1L, 7L, 8L)).thenReturn(Optional.of(earlier));

		var view = service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 4, "better");

		assertThat(view.rating()).isEqualTo(4);
		assertThat(earlier.getRating()).isEqualTo(4);
		assertThat(earlier.getComment()).isEqualTo("better");
	}

	@Test
	void aTeacherSeesOnlyTheirSelfAppraisalWhileTheCycleIsOpen() {
		when(feedbackRepository.findByCycleIdAndTeacherId(1L, 7L)).thenReturn(List.of(
				new TeacherFeedback(cycle, teacher, teacher, FeedbackSource.SELF, 4, "mine"),
				new TeacherFeedback(cycle, teacher, manager, FeedbackSource.MANAGER, 3, "private"),
				new TeacherFeedback(cycle, teacher, colleague, FeedbackSource.PEER, 5, "private")));

		assertThat(service.selfAppraisal(1L, 7L).feedback()).singleElement().satisfies(f -> assertThat(f.source()).isEqualTo(FeedbackSource.SELF));
		assertThat(service.adminAppraisal(1L, 7L).feedback()).hasSize(3);
	}

	@Test
	void onceClosedATeacherSeesManagerRatingsNamedAndPeerRatingsAnonymous() {
		when(feedbackRepository.findByCycleIdAndTeacherId(1L, 7L)).thenReturn(List.of(
				new TeacherFeedback(cycle, teacher, manager, FeedbackSource.MANAGER, 3, "work on pacing"),
				new TeacherFeedback(cycle, teacher, colleague, FeedbackSource.PEER, 5, "great mentor")));
		cycle.close();

		var feedback = service.selfAppraisal(1L, 7L).feedback();

		assertThat(feedback).hasSize(2);
		assertThat(feedback).filteredOn(f -> f.source() == FeedbackSource.MANAGER).singleElement()
				.satisfies(f -> assertThat(f.reviewerName()).isEqualTo("Head Teacher"));
		assertThat(feedback).filteredOn(f -> f.source() == FeedbackSource.PEER).singleElement()
				.satisfies(f -> assertThat(f.reviewerName()).isNull());
	}

	@Test
	void cyclesNeedAnUnusedNameAndSaneDates() {
		when(cycleRepository.existsByNameIgnoreCase("Term 1")).thenReturn(true);

		assertThatThrownBy(() -> service.createCycle("Term 1", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 2, 1)))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.createCycle("Term 2", LocalDate.of(2026, 2, 1), LocalDate.of(2026, 1, 1)))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(service.createCycle("Term 2", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 12, 20)).status()).isEqualTo(AppraisalCycleStatus.OPEN);
	}

	@Test
	void goalsCanBeMarkedAchievedByAReviewer() {
		TeacherGoal goal = new TeacherGoal(cycle, teacher, "Run a reading club", null);
		when(goalRepository.findById(5L)).thenReturn(Optional.of(goal));
		when(goalRepository.findCycleIdById(5L)).thenReturn(Optional.of(1L));

		var view = service.updateGoal(5L, "Run a reading club", "weekly", GoalStatus.ACHIEVED);

		assertThat(view.status()).isEqualTo(GoalStatus.ACHIEVED);
		assertThat(view.description()).isEqualTo("weekly");
		// The cycle is locked before the goal (which loads the cycle too) is read, so a close that just finished is seen.
		var order = org.mockito.Mockito.inOrder(cycleRepository, goalRepository);
		order.verify(cycleRepository).findWithLockById(1L);
		order.verify(goalRepository).findById(5L);
		assertThatThrownBy(() -> service.updateGoal(5L, " ", null, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aRevisedRatingLeavesTheEarlierOneInTheAuditTrail() {
		TeacherFeedback earlier = new TeacherFeedback(cycle, teacher, manager, FeedbackSource.MANAGER, 2, "weak");
		when(feedbackRepository.findByCycleIdAndTeacherIdAndReviewerId(1L, 7L, 8L)).thenReturn(Optional.of(earlier));

		service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 4, "better");

		var before = org.mockito.ArgumentCaptor.forClass(Object.class);
		var after = org.mockito.ArgumentCaptor.forClass(Object.class);
		verify(auditLogService).record(eq("TeacherFeedback"), any(), eq("REVISE"), before.capture(), after.capture());
		assertThat(before.getValue().toString()).contains("rating=2").contains("weak");
		assertThat(after.getValue().toString()).contains("rating=4").contains("better");
	}

	@Test
	void aFirstRatingIsAuditedAsCreatedAndClosingACycleIsAudited() {
		service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 4, null);
		verify(auditLogService).record(eq("TeacherFeedback"), any(), eq("CREATE"), isNull(), any());

		service.closeCycle(1L);
		verify(auditLogService).record(eq("AppraisalCycle"), eq(1L), eq("CLOSE"), any(), any());
	}

	@Test
	void theViewerOwnRatingIsFlaggedSoTheFormCanOpenPrefilledAndPeerIdentityStaysHidden() {
		when(feedbackRepository.findByCycleIdAndTeacherId(1L, 7L)).thenReturn(List.of(
				new TeacherFeedback(cycle, teacher, manager, FeedbackSource.MANAGER, 3, "mine"),
				new TeacherFeedback(cycle, teacher, colleague, FeedbackSource.PEER, 5, "theirs")));

		var asManager = service.adminAppraisal(1L, 7L, 8L).feedback();

		assertThat(asManager).filteredOn(f -> f.source() == FeedbackSource.MANAGER).singleElement().satisfies(f -> assertThat(f.mine()).isTrue());
		assertThat(asManager).filteredOn(f -> f.source() == FeedbackSource.PEER).singleElement().satisfies(f -> assertThat(f.mine()).isFalse());
		assertThat(service.adminAppraisal(1L, 7L).feedback()).noneMatch(AppraisalService.FeedbackView::mine);
		cycle.close();
		assertThat(service.selfAppraisal(1L, 7L).feedback()).noneMatch(AppraisalService.FeedbackView::mine);
	}

	@Test
	void aCycleCannotBeCreatedWhileAnotherIsOpen() {
		when(cycleRepository.findByStatus(AppraisalCycleStatus.OPEN)).thenReturn(List.of(cycle));

		assertThatThrownBy(() -> service.createCycle("Term 2", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 12, 20)))
				.isInstanceOf(InvalidRequestException.class).hasMessage("Close Term 1 before creating a new appraisal cycle");
		verify(cycleRepository, org.mockito.Mockito.never()).save(any());

		cycle.close();
		when(cycleRepository.findByStatus(AppraisalCycleStatus.OPEN)).thenReturn(List.of());
		assertThat(service.createCycle("Term 1b", LocalDate.of(2026, 10, 1), LocalDate.of(2026, 12, 20)).status()).isEqualTo(AppraisalCycleStatus.OPEN);
	}

	@Test
	void theReportingManagerMayGiveTheManagerRatingButAnotherReviewerMayNot() {
		assertThat(service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 4, null).source()).isEqualTo(FeedbackSource.MANAGER);

		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 9L, FeedbackSource.MANAGER, 4, null))
				.isInstanceOf(AuthorizationDeniedException.class)
				.hasMessage("Only the reporting manager or the school owner can give the manager rating");
		assertThat(service.giveFeedback(1L, 7L, 9L, FeedbackSource.PEER, 4, null).source()).isEqualTo(FeedbackSource.PEER);
	}

	@Test
	void anOwnerMayGiveTheManagerRatingEvenWithoutAReportingManager() {
		StaffProfile noManager = staff(StaffProfileStatus.ACTIVE);
		when(staffProfileRepository.findByPersonId(7L)).thenReturn(Optional.of(noManager));
		TenantContext.set(1L, 40L);

		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 9L, FeedbackSource.MANAGER, 3, null)).isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.MANAGER, 3, null)).isInstanceOf(AuthorizationDeniedException.class);

		when(membershipRepository.existsByUserIdAndStatusAndOwner(40L, MembershipStatus.ACTIVE, true)).thenReturn(true);
		assertThat(service.giveFeedback(1L, 7L, 9L, FeedbackSource.MANAGER, 3, null).source()).isEqualTo(FeedbackSource.MANAGER);
		assertThat(managerPolicy.callerMayRate(7L)).isTrue();
	}

	@Test
	void staffWithoutAClassAssignmentCanBeRatedAndGivenGoalsIfTheirProfileIsActive() {
		StaffProfile clerk = staff(StaffProfileStatus.ON_LEAVE);
		when(staffProfileRepository.findByPersonId(9L)).thenReturn(Optional.of(clerk));

		assertThat(service.giveFeedback(1L, 9L, 8L, FeedbackSource.PEER, 4, null).source()).isEqualTo(FeedbackSource.PEER);
		assertThat(service.addGoal(1L, 9L, "Digitise records", null).title()).isEqualTo("Digitise records");

		StaffProfile resigned = staff(StaffProfileStatus.RESIGNED);
		when(staffProfileRepository.findByPersonId(9L)).thenReturn(Optional.of(resigned));
		assertThatThrownBy(() -> service.addGoal(1L, 9L, "Late", null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aPersonOutsideTheCallersCampusesAnswersAsMissingOnReadsRatingsAndGoals() {
		org.mockito.Mockito.doThrow(new IllegalArgumentException("No person with id 7")).when(kpiService).requireVisible(7L);
		TeacherGoal goal = new TeacherGoal(cycle, teacher, "Reading club", null);
		when(goalRepository.findById(5L)).thenReturn(Optional.of(goal));
		when(goalRepository.findCycleIdById(5L)).thenReturn(Optional.of(1L));

		assertThatThrownBy(() -> service.adminAppraisal(1L, 7L)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.giveFeedback(1L, 7L, 8L, FeedbackSource.PEER, 3, null)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.addGoal(1L, 7L, "Goal", null)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.updateGoal(5L, "Reading club", null, GoalStatus.ACHIEVED)).isInstanceOf(IllegalArgumentException.class);
		// rating yourself is never blocked by your own campus
		assertThat(service.giveFeedback(1L, 7L, 7L, FeedbackSource.SELF, 3, null).source()).isEqualTo(FeedbackSource.SELF);
	}

	@Test
	void afterCloseOnlyAGoalsOutcomeCanChangeNotItsWording() {
		TeacherGoal goal = new TeacherGoal(cycle, teacher, "Run a reading club", "weekly");
		when(goalRepository.findById(5L)).thenReturn(Optional.of(goal));
		when(goalRepository.findCycleIdById(5L)).thenReturn(Optional.of(1L));
		cycle.close();

		// the client always resends the current wording: the same text (even padded) is fine
		var view = service.updateGoal(5L, "  Run a reading club ", "weekly", GoalStatus.ACHIEVED);
		assertThat(view.status()).isEqualTo(GoalStatus.ACHIEVED);
		assertThat(view.title()).isEqualTo("Run a reading club");

		assertThatThrownBy(() -> service.updateGoal(5L, "Run a chess club", "weekly", GoalStatus.MISSED)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.updateGoal(5L, "Run a reading club", "daily", GoalStatus.MISSED)).isInstanceOf(InvalidRequestException.class);
		assertThat(goal.getStatus()).isEqualTo(GoalStatus.ACHIEVED);
		assertThat(goal.getTitle()).isEqualTo("Run a reading club");
	}

	@Test
	void aCycleWithPendingManagerRatingsCannotBeClosed() {
		when(overviewService.blockingClose(1L)).thenReturn(2);

		assertThatThrownBy(() -> service.closeCycle(1L)).isInstanceOf(InvalidRequestException.class)
				.hasMessage("2 people still need a manager rating before Term 1 can be closed");

		assertThat(cycle.isOpen()).isTrue();
		verify(overviewService, org.mockito.Mockito.never()).freeze(any());
		verify(cycleRepository, org.mockito.Mockito.never()).save(any());
	}

	@Test
	void onlyASoleOwnerWithoutAReportingManagerHasNobodyToRateThem() {
		StaffProfile ownerProfile = staff(StaffProfileStatus.ACTIVE);
		var profiles = java.util.Map.of(9L, ownerProfile);
		when(membershipRepository.findActiveOwnerPersonIds()).thenReturn(java.util.Set.of(9L));
		assertThat(managerPolicy.withoutPossibleRater(profiles)).containsExactly(9L);

		StaffProfile managerProfile = staff(StaffProfileStatus.ACTIVE);
		when(managerProfile.getPerson()).thenReturn(manager);
		when(ownerProfile.getReportingManager()).thenReturn(managerProfile);
		assertThat(managerPolicy.withoutPossibleRater(profiles)).isEmpty();

		when(ownerProfile.getReportingManager()).thenReturn(null);
		when(membershipRepository.findActiveOwnerPersonIds()).thenReturn(java.util.Set.of(8L, 9L));
		assertThat(managerPolicy.withoutPossibleRater(profiles)).isEmpty();
	}

	@Test
	void closingTakesTheCycleLockAndFreezesTheResults() {
		service.closeCycle(1L);

		verify(cycleRepository).findWithLockById(1L);
		verify(overviewService).freeze(cycle);
		assertThat(cycle.isOpen()).isFalse();
	}

	@Test
	void aClosedCycleIsReadFromItsStoredResultAndAnOldOneWithoutRowsStaysLive() {
		AppraisalResult stored = resultStore.newResult(1L, 7L, 81.0, new MetricValue(90.0, 12), 4.0, "Anil Rao", "E1", "Teacher", null, null,
				new AppraisalResultStore.Frozen(List.of(new KpiService.Definition(KpiMetric.STAFF_PRESENCE, true, 1, java.math.BigDecimal.valueOf(95), null)),
						List.of(new KpiService.Cell(KpiMetric.STAFF_PRESENCE, 90.0, 12, 81.0, null)),
						new GroupRules(3L, "Teachers", java.math.BigDecimal.valueOf(80), 1, true, null), new EligibilityRule.Eligibility(true, List.of())));
		cycle.close();

		// no rows (closed before results were stored): live calculation, nothing acknowledged
		var old = service.selfAppraisal(1L, 7L);
		assertThat(old.acknowledgedAt()).isNull();
		verify(kpiService).selfScorecard(7L, cycle.getStartDate(), cycle.getEndDate());

		when(resultRepository.findByCycleIdAndPersonId(1L, 7L)).thenReturn(Optional.of(stored));
		var frozen = service.adminAppraisal(1L, 7L);
		assertThat(frozen.scorecard().teachers()).singleElement().satisfies(row -> {
			assertThat(row.overallScore()).isEqualTo(81.0);
			assertThat(row.cells()).singleElement().satisfies(c -> assertThat(c.value()).isEqualTo(90.0));
		});
		assertThat(frozen.scorecard().groups()).singleElement().satisfies(g -> {
			assertThat(g.groupName()).isEqualTo("Teachers");
			assertThat(g.metrics()).hasSize(1);
		});
		assertThat(frozen.scorecard().teachers().get(0).groupId()).isEqualTo(3L);
	}

	@Test
	void acknowledgingNeedsAClosedCycleAndAStoredResultAndKeepsTheFirstTime() {
		AppraisalResult stored = resultStore.newResult(1L, 7L, 81.0, null, 4.0, "Anil Rao", null, null, null, null,
				new AppraisalResultStore.Frozen(List.of(), List.of(), null, null));
		when(resultRepository.findByCycleIdAndPersonId(1L, 7L)).thenReturn(Optional.of(stored));

		assertThatThrownBy(() -> service.acknowledge(1L, 7L)).isInstanceOf(InvalidRequestException.class);
		cycle.close();
		assertThatThrownBy(() -> service.acknowledge(1L, 9L)).isInstanceOf(InvalidRequestException.class);

		var first = service.acknowledge(1L, 7L);
		var again = service.acknowledge(1L, 7L);

		assertThat(first.acknowledgedAt()).isNotNull();
		assertThat(again.acknowledgedAt()).isEqualTo(first.acknowledgedAt());
		verify(auditLogService, org.mockito.Mockito.times(1)).record(eq("AppraisalResult"), any(), eq("ACKNOWLEDGE"), isNull(), any());
		assertThat(service.selfAppraisal(1L, 7L).acknowledgedAt()).isEqualTo(first.acknowledgedAt());
	}

	private AppraisalService.RaiseBasis basis(Long personId, Boolean eligible) {
		return new AppraisalService.RaiseBasis(personId, "Anil Rao", "E1", "Teacher", null, "Teachers", "Term 1", true, 4.0, eligible,
				eligible == null || eligible ? List.of() : List.of("No manager rating"), null);
	}

	@Test
	void raiseBasisAndRaiseBasesComeFromTheSameAnswerAndANewPersonMustExist() {
		AppraisalService.RaiseBasis row = basis(7L, true);
		when(personRepository.existsById(7L)).thenReturn(true);
		when(overviewService.raiseBasis(1L, 7L)).thenReturn(row);
		when(overviewService.raiseBases(1L)).thenReturn(List.of(row, basis(8L, false)));

		assertThat(service.raiseBases(1L)).contains(service.raiseBasis(1L, 7L));
		assertThatThrownBy(() -> service.raiseBasis(1L, 404L)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.raiseBases(99L)).isInstanceOf(IllegalArgumentException.class);
	}
}
