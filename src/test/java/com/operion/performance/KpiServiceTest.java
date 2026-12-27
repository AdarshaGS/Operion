package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.operion.academic.TeacherAssignment;
import com.operion.academic.TeacherAssignmentRepository;
import com.operion.academic.TeacherAssignmentStatus;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.identity.Person;
import com.operion.organisation.Campus;
import com.operion.learning.LessonPlan;
import com.operion.learning.LessonPlanRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Scoring and provider arithmetic, with the repositories mocked - no database needed. */
class KpiServiceTest {

	private static final LocalDate FROM = LocalDate.of(2026, 9, 1);
	private static final LocalDate TO = LocalDate.of(2026, 9, 30);
	private static final KpiPeriod PERIOD = new KpiPeriod(FROM, TO);

	private final KpiDefinitionRepository definitionRepository = mock(KpiDefinitionRepository.class);
	private final TeacherAssignmentRepository assignmentRepository = mock(TeacherAssignmentRepository.class);
	private final KpiMetricProvider provider = mock(KpiMetricProvider.class);
	private final AppraisalGroupService groupService = mock(AppraisalGroupService.class);
	private final StaffProfileRepository staffProfileRepository = mock(StaffProfileRepository.class);
	private final CampusScope campusScope = mock(CampusScope.class);
	private final KpiService service = new KpiService(definitionRepository, assignmentRepository, staffProfileRepository, campusScope,
			List.of(provider), groupService);

	@BeforeEach
	void open() {
		when(campusScope.allows(any())).thenReturn(true);
		defaultGroup();
		when(definitionRepository.saveAll(any())).thenAnswer(i -> i.getArgument(0));
		when(definitionRepository.save(any())).thenAnswer(i -> i.getArgument(0));
	}

	/** A staff profile for a person, optionally on a campus. */
	private StaffProfile profile(Person person, StaffProfileStatus status, Long campusId) {
		StaffProfile profile = mock(StaffProfile.class);
		when(profile.getPerson()).thenReturn(person);
		when(profile.getStatus()).thenReturn(status);
		if (campusId != null) {
			Campus campus = mock(Campus.class);
			when(campus.getId()).thenReturn(campusId);
			when(profile.getCampus()).thenReturn(campus);
		}
		return profile;
	}

	private static Person person(long id, String first, String last) {
		Person person = mock(Person.class);
		when(person.getId()).thenReturn(id);
		when(person.getFirstName()).thenReturn(first);
		when(person.getLastName()).thenReturn(last);
		return person;
	}

	private void teachers(Person... people) {
		List<TeacherAssignment> assignments = java.util.Arrays.stream(people).map(p -> {
			TeacherAssignment a = mock(TeacherAssignment.class);
			when(a.getTeacherPerson()).thenReturn(p);
			return a;
		}).toList();
		when(assignmentRepository.findByStatus(TeacherAssignmentStatus.ACTIVE)).thenReturn(assignments);
	}

	private static final Long GROUP = 1L;

	private static KpiDefinition enabled(KpiMetric metric, int weight, double target) {
		return enabled(GROUP, metric, weight, target, metric.defaultDays());
	}

	private static KpiDefinition enabled(Long groupId, KpiMetric metric, int weight, double target, Integer days) {
		KpiDefinition d = new KpiDefinition(groupId, metric);
		d.configure(true, weight, BigDecimal.valueOf(target), days);
		return d;
	}

	private static AppraisalGroupService.GroupConfig config(Long id, String name, boolean isDefault, List<Long> designationIds, KpiDefinition... metrics) {
		return new AppraisalGroupService.GroupConfig(new GroupRules(id, name, BigDecimal.valueOf(80), 1, true, null), isDefault,
				KpiService.expand(List.of(metrics)), designationIds);
	}

	/** One default group holding these metrics, and no other group. */
	private void defaultGroup(KpiDefinition... metrics) {
		groups(config(GROUP, "All staff", true, List.of(), metrics));
	}

	private void groups(AppraisalGroupService.GroupConfig... all) {
		when(groupService.directory()).thenReturn(AppraisalGroupService.Directory.of(List.of(all)));
	}

	private static void designate(StaffProfile profile, long designationId) {
		com.operion.organisation.Designation d = designation(designationId);
		when(profile.getDesignation()).thenReturn(d);
	}

	private static com.operion.organisation.Designation designation(long id) {
		com.operion.organisation.Designation d = mock(com.operion.organisation.Designation.class);
		when(d.getId()).thenReturn(id);
		return d;
	}

	@Test
	void nothingIsTrackedUntilTheOrganisationOptsIn() {
		defaultGroup();
		teachers(person(1, "Anil", "Rao"));

		KpiService.Scorecard scorecard = service.scorecard(FROM, TO);

		assertThat(scorecard.groups()).singleElement().satisfies(g -> assertThat(g.metrics()).isEmpty());
		assertThat(scorecard.teachers()).singleElement().satisfies(row -> {
			assertThat(row.overallScore()).isNull();
			assertThat(row.cells()).isEmpty();
		});
		assertThat(service.definitions(GROUP)).hasSize(KpiMetric.values().length).noneMatch(KpiService.Definition::enabled);
	}

	@Test
	void scoresAgainstTheTargetAndWeighsMetrics() {
		defaultGroup(enabled(KpiMetric.STAFF_PUNCTUALITY, 3, 90), enabled(KpiMetric.STAFF_PRESENCE, 1, 100));
		Person anil = person(1, "Anil", "Rao");
		teachers(anil);
		when(provider.supports()).thenReturn(Set.of(KpiMetric.STAFF_PUNCTUALITY, KpiMetric.STAFF_PRESENCE));
		// 81% against a 90% target = 90 score; 60% against 100% = 60 score
		when(provider.compute(eq(KpiMetric.STAFF_PUNCTUALITY), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(81, 20)));
		when(provider.compute(eq(KpiMetric.STAFF_PRESENCE), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(60, 20)));

		KpiService.TeacherRow row = service.scorecard(FROM, TO).teachers().get(0);

		// (90*3 + 60*1) / 4
		assertThat(row.overallScore()).isEqualTo(82.5);
	}

	@Test
	void beatingTheTargetCapsAtFullMarks() {
		defaultGroup(enabled(KpiMetric.STAFF_PRESENCE, 1, 80));
		teachers(person(1, "Anil", "Rao"));
		when(provider.supports()).thenReturn(Set.of(KpiMetric.STAFF_PRESENCE));
		when(provider.compute(eq(KpiMetric.STAFF_PRESENCE), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(100, 10)));

		assertThat(service.scorecard(FROM, TO).teachers().get(0).overallScore()).isEqualTo(100.0);
	}

	@Test
	void aMetricWithNoRecordsIsLeftOutRatherThanScoredZero() {
		defaultGroup(enabled(KpiMetric.STAFF_PUNCTUALITY, 1, 100), enabled(KpiMetric.STAFF_PRESENCE, 1, 100));
		teachers(person(1, "Anil", "Rao"), person(2, "Bela", "Shah"));
		when(provider.supports()).thenReturn(Set.of(KpiMetric.STAFF_PUNCTUALITY, KpiMetric.STAFF_PRESENCE));
		when(provider.compute(eq(KpiMetric.STAFF_PUNCTUALITY), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(50, 10)));
		when(provider.compute(eq(KpiMetric.STAFF_PRESENCE), eq(PERIOD), any())).thenReturn(Map.of());

		List<KpiService.TeacherRow> rows = service.scorecard(FROM, TO).teachers();

		assertThat(rows.get(0).person().getLastName()).isEqualTo("Rao");
		assertThat(rows.get(0).overallScore()).isEqualTo(50.0);
		assertThat(rows.get(1).overallScore()).isNull();
		assertThat(rows.get(1).cells()).allMatch(c -> c.value() == null && c.score() == null);
	}

	@Test
	void rejectsAnInvertedPeriod() {
		assertThatThrownBy(() -> service.scorecard(TO, FROM)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void configureValidatesWeightAndTarget() {
		when(definitionRepository.findByGroupIdAndMetric(any(), any())).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.configure(GROUP, KpiMetric.STAFF_PRESENCE, true, 0, BigDecimal.valueOf(90), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.configure(GROUP, KpiMetric.STAFF_PRESENCE, true, 1, BigDecimal.ZERO, null))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.configure(GROUP, KpiMetric.STAFF_PRESENCE, true, 1, BigDecimal.valueOf(101), null))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void lessonPlanMetricsCountOnTimeSubmissionsAndReviewedOutcomes() {
		LessonPlanRepository planRepository = mock(LessonPlanRepository.class);
		Person author = person(7, "Anil", "Rao");
		Person reviewer = person(9, "Head", "Teacher");
		LocalDate planDate = LocalDate.of(2026, 9, 10);
		Instant dayBefore = planDate.minusDays(1).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant();
		Instant dayAfter = planDate.plusDays(1).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant();

		LessonPlan onTimeApproved = new LessonPlan(null, null, planDate, "A", null, null, null, author);
		onTimeApproved.submit(dayBefore);
		onTimeApproved.approve(reviewer, null, dayBefore);
		LessonPlan lateRejected = new LessonPlan(null, null, planDate, "B", null, null, null, author);
		lateRejected.submit(dayAfter);
		lateRejected.reject(reviewer, "redo", dayAfter);
		LessonPlan draft = new LessonPlan(null, null, planDate, "C", null, null, null, author);
		when(planRepository.findByPlanDateBetween(FROM, TO)).thenReturn(List.of(onTimeApproved, lateRejected, draft));
		LessonPlanKpiProvider planProvider = new LessonPlanKpiProvider(planRepository);

		MetricValue onTime = planProvider.compute(KpiMetric.LESSON_PLAN_ON_TIME, PERIOD, null).get(7L);
		MetricValue approval = planProvider.compute(KpiMetric.LESSON_PLAN_APPROVAL, PERIOD, null).get(7L);

		// the unsubmitted draft is in neither denominator
		assertThat(onTime.value()).isEqualTo(50.0);
		assertThat(onTime.sample()).isEqualTo(2);
		assertThat(approval.value()).isEqualTo(50.0);
		assertThat(approval.sample()).isEqualTo(2);
	}

	@Test
	void countMetricsAllowLargerTargetsAndPercentMetricsDoNot() {
		when(definitionRepository.findByGroupIdAndMetric(any(), any())).thenReturn(Optional.empty());
		when(definitionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

		assertThat(service.configure(GROUP, KpiMetric.HOMEWORK_ISSUED, true, 1, BigDecimal.valueOf(40), null).target()).isEqualByComparingTo("40");
		assertThatThrownBy(() -> service.configure(GROUP, KpiMetric.HOMEWORK_ISSUED, true, 1, BigDecimal.valueOf(1000), null))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void aMetricThatUsesDaysNeedsThem() {
		when(definitionRepository.findByGroupIdAndMetric(any(), any())).thenReturn(Optional.empty());
		when(definitionRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

		assertThatThrownBy(() -> service.configure(GROUP, KpiMetric.MARKS_ENTRY_ON_TIME, true, 1, BigDecimal.valueOf(90), null))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(service.configure(GROUP, KpiMetric.MARKS_ENTRY_ON_TIME, true, 1, BigDecimal.valueOf(90), 5).paramDays()).isEqualTo(5);
		// a metric that does not use days drops any it is sent
		assertThat(service.configure(GROUP, KpiMetric.STAFF_PRESENCE, true, 1, BigDecimal.valueOf(90), 5).paramDays()).isNull();
	}

	@Test
	void outcomeMetricsAreScoredAgainstTheTeachersOwnPreviousPeriod() {
		defaultGroup(enabled(KpiMetric.OUTCOME_PASS_RATE, 1, 100));
		teachers(person(1, "Anil", "Rao"), person(2, "Bela", "Shah"), person(3, "Chitra", "Das"));
		when(provider.supports()).thenReturn(Set.of(KpiMetric.OUTCOME_PASS_RATE));
		when(provider.compute(eq(KpiMetric.OUTCOME_PASS_RATE), eq(PERIOD), any()))
				.thenReturn(Map.of(1L, new MetricValue(60, 30), 2L, new MetricValue(90, 30), 3L, new MetricValue(70, 30)));
		when(provider.compute(eq(KpiMetric.OUTCOME_PASS_RATE), eq(PERIOD.previous()), any()))
				.thenReturn(Map.of(1L, new MetricValue(80, 30), 2L, new MetricValue(80, 30)));

		List<KpiService.TeacherRow> rows = service.scorecard(FROM, TO).teachers();

		// dropped from 80 to 60: 75; improved from 80 to 90: capped at 100; no earlier period: shown but unscored
		// rows are alphabetical by last name: Das, Rao, Shah
		assertThat(rows.get(0).overallScore()).isNull();
		assertThat(rows.get(0).cells().get(0).value()).isEqualTo(70.0);
		assertThat(rows.get(1).overallScore()).isEqualTo(75.0);
		assertThat(rows.get(1).cells().get(0).previous()).isEqualTo(80.0);
		assertThat(rows.get(2).overallScore()).isEqualTo(100.0);
	}

	@Test
	void theWholePreviousPeriodIsTheSameLengthEndingTheDayBefore() {
		KpiPeriod previous = PERIOD.previous();

		assertThat(PERIOD.days()).isEqualTo(30);
		assertThat(previous.days()).isEqualTo(30);
		assertThat(previous.to()).isEqualTo(FROM.minusDays(1));
	}

	@Test
	void scorecardForNarrowsToOneTeacher() {
		defaultGroup();
		teachers(person(1, "Anil", "Rao"), person(2, "Bela", "Shah"));

		assertThat(service.scorecardFor(2L, FROM, TO).teachers()).singleElement().satisfies(row -> assertThat(row.person().getId()).isEqualTo(2L));
		assertThat(service.scorecardFor(99L, FROM, TO).teachers()).isEmpty();
	}

	@Test
	void staffWithoutAClassAssignmentAreOnTheScorecardAndNonTeachingMetricsAreSimplyEmpty() {
		Person teacher = person(1, "Anil", "Rao");
		Person clerk = person(2, "Chitra", "Das");
		Person resigned = person(3, "Dev", "Nair");
		teachers(teacher);
		StaffProfile clerkProfile = profile(clerk, StaffProfileStatus.ACTIVE, null);
		StaffProfile resignedProfile = profile(resigned, StaffProfileStatus.RESIGNED, null);
		when(staffProfileRepository.findAll()).thenReturn(List.of(clerkProfile, resignedProfile));
		defaultGroup(enabled(KpiMetric.STAFF_PRESENCE, 1, 100));
		when(provider.supports()).thenReturn(java.util.Set.of(KpiMetric.STAFF_PRESENCE));
		when(provider.compute(any(), any(), any())).thenReturn(java.util.Map.of(2L, new MetricValue(90.0, 10)));

		var rows = service.scorecard(FROM, TO).teachers();

		assertThat(rows).extracting(r -> r.person().getId()).containsExactlyInAnyOrder(1L, 2L);
		assertThat(rows).filteredOn(r -> r.person().getId() == 1L).singleElement().satisfies(r -> assertThat(r.overallScore()).isNull());
		assertThat(rows).filteredOn(r -> r.person().getId() == 2L).singleElement().satisfies(r -> assertThat(r.overallScore()).isEqualTo(90.0));
	}

	@Test
	void aRequestedCampusKeepsThatCampusAndOrgWideStaff() {
		Person here = person(1, "Anil", "Rao");
		Person there = person(2, "Bela", "Shah");
		Person everywhere = person(3, "Chitra", "Das");
		teachers();
		StaffProfile p1 = profile(here, StaffProfileStatus.ACTIVE, 10L);
		StaffProfile p2 = profile(there, StaffProfileStatus.ACTIVE, 20L);
		StaffProfile p3 = profile(everywhere, StaffProfileStatus.ON_LEAVE, null);
		when(staffProfileRepository.findAll()).thenReturn(List.of(p1, p2, p3));

		assertThat(service.roster(10L).keySet()).containsExactlyInAnyOrder(1L, 3L);
		assertThat(service.roster(null).keySet()).containsExactlyInAnyOrder(1L, 2L, 3L);
	}

	@Test
	void aCampusTiedCallerNeverSeesOtherCampusesAndAnOutsiderIsAsGoodAsMissing() {
		Person here = person(1, "Anil", "Rao");
		Person there = person(2, "Bela", "Shah");
		teachers();
		StaffProfile hereProfile = profile(here, StaffProfileStatus.ACTIVE, 10L);
		StaffProfile thereProfile = profile(there, StaffProfileStatus.ACTIVE, 20L);
		when(staffProfileRepository.findAll()).thenReturn(List.of(hereProfile, thereProfile));
		when(staffProfileRepository.findByPersonId(1L)).thenReturn(Optional.of(hereProfile));
		when(staffProfileRepository.findByPersonId(2L)).thenReturn(Optional.of(thereProfile));
		when(campusScope.allows(20L)).thenReturn(false);
		defaultGroup();

		assertThat(service.roster(null).keySet()).containsExactly(1L);
		assertThat(service.roster(20L).keySet()).isEmpty();
		assertThat(service.scorecardFor(1L, FROM, TO).teachers()).hasSize(1);
		assertThatThrownBy(() -> service.scorecardFor(2L, FROM, TO)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> service.requireVisible(2L)).isInstanceOf(IllegalArgumentException.class);
		// the system view used when a cycle closes is not limited by who closes it
		assertThat(service.scorecardUnscoped(FROM, TO).teachers()).hasSize(2);
	}

	@Test
	void savingAllMetricsIsAllOrNothingAndNamesTheBadMetric() {
		assertThatThrownBy(() -> service.saveConfiguration(GROUP, List.of(
				new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 2, BigDecimal.valueOf(90), null),
				new KpiService.MetricUpdate(KpiMetric.STAFF_PUNCTUALITY, true, 500, BigDecimal.valueOf(90), null))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining(KpiMetric.STAFF_PUNCTUALITY.label());
		verify(definitionRepository, never()).saveAll(any());

		assertThatThrownBy(() -> service.saveConfiguration(GROUP, List.of(
				new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 2, BigDecimal.valueOf(90), null),
				new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 3, BigDecimal.valueOf(90), null))))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("listed twice");
		verify(definitionRepository, never()).saveAll(any());

		var saved = service.saveConfiguration(GROUP, List.of(new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 2, BigDecimal.valueOf(90), null)));
		verify(definitionRepository).saveAll(any());
		assertThat(saved).hasSize(KpiMetric.values().length);
		assertThat(saved).filteredOn(KpiService.Definition::enabled).singleElement().satisfies(d -> assertThat(d.weight()).isEqualTo(2));
	}

	@Test
	void metricsNotListedInASaveKeepTheirStoredValues() {
		KpiDefinition stored = enabled(KpiMetric.STAFF_PUNCTUALITY, 5, 70);
		when(definitionRepository.findByGroupId(GROUP)).thenReturn(List.of(stored));

		var saved = service.saveConfiguration(GROUP, List.of(new KpiService.MetricUpdate(KpiMetric.STAFF_PRESENCE, true, 2, BigDecimal.valueOf(90), null)));

		assertThat(saved).filteredOn(KpiService.Definition::enabled).extracting(KpiService.Definition::metric)
				.containsExactlyInAnyOrder(KpiMetric.STAFF_PUNCTUALITY, KpiMetric.STAFF_PRESENCE);
		assertThat(saved).filteredOn(d -> d.metric() == KpiMetric.STAFF_PUNCTUALITY).singleElement()
				.satisfies(d -> assertThat(d.weight()).isEqualTo(5));
	}

	@Test
	void twoGroupsScoreTheSameMetricWithTheirOwnTargetsAndWeights() {
		Person teacher = person(1, "Anil", "Rao");
		Person clerk = person(2, "Chitra", "Das");
		StaffProfile teacherProfile = profile(teacher, StaffProfileStatus.ACTIVE, null);
		StaffProfile clerkProfile = profile(clerk, StaffProfileStatus.ACTIVE, null);
		designate(teacherProfile, 10);
		when(staffProfileRepository.findAll()).thenReturn(List.of(teacherProfile, clerkProfile));
		groups(config(5L, "Teachers", false, List.of(10L), enabled(5L, KpiMetric.STAFF_PRESENCE, 3, 90, null),
				enabled(5L, KpiMetric.STAFF_PUNCTUALITY, 1, 100, null)),
				config(GROUP, "All staff", true, List.of(), enabled(KpiMetric.STAFF_PRESENCE, 1, 100)));
		when(provider.supports()).thenReturn(Set.of(KpiMetric.STAFF_PRESENCE, KpiMetric.STAFF_PUNCTUALITY));
		when(provider.compute(eq(KpiMetric.STAFF_PRESENCE), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(81, 20), 2L, new MetricValue(81, 20)));
		when(provider.compute(eq(KpiMetric.STAFF_PUNCTUALITY), eq(PERIOD), any())).thenReturn(Map.of(1L, new MetricValue(60, 20)));

		KpiService.Scorecard scorecard = service.scorecard(FROM, TO);

		// The same 81% is 90 against 90 for teachers, and 81 against 100 for everyone else.
		assertThat(scorecard.groups()).extracting(KpiService.GroupMetrics::groupName).containsExactly("Teachers", "All staff");
		assertThat(scorecard.groups().get(0).metrics()).hasSize(2);
		assertThat(scorecard.groups().get(1).metrics()).hasSize(1);
		assertThat(scorecard.teachers()).filteredOn(r -> r.person().getId() == 1L).singleElement().satisfies(r -> {
			assertThat(r.groupName()).isEqualTo("Teachers");
			assertThat(r.groupId()).isEqualTo(5L);
			assertThat(r.overallScore()).isEqualTo((90.0 * 3 + 60.0) / 4);
		});
		assertThat(scorecard.teachers()).filteredOn(r -> r.person().getId() == 2L).singleElement().satisfies(r -> {
			assertThat(r.groupName()).isEqualTo("All staff");
			assertThat(r.overallScore()).isEqualTo(81.0);
		});
		// Presence has the same days (none) in both groups: measured once, not once per group.
		verify(provider, times(1)).compute(eq(KpiMetric.STAFF_PRESENCE), eq(PERIOD), any());
	}

	@Test
	void theSameMetricWithDifferentDaysIsMeasuredOncePerDaysValue() {
		Person a = person(1, "Anil", "Rao");
		Person b = person(2, "Chitra", "Das");
		StaffProfile profileA = profile(a, StaffProfileStatus.ACTIVE, null);
		StaffProfile profileB = profile(b, StaffProfileStatus.ACTIVE, null);
		designate(profileA, 10);
		when(staffProfileRepository.findAll()).thenReturn(List.of(profileA, profileB));
		groups(config(5L, "Teachers", false, List.of(10L), enabled(5L, KpiMetric.MARKS_ENTRY_ON_TIME, 1, 100, 3)),
				config(GROUP, "All staff", true, List.of(), enabled(GROUP, KpiMetric.MARKS_ENTRY_ON_TIME, 1, 100, 7)));
		when(provider.supports()).thenReturn(Set.of(KpiMetric.MARKS_ENTRY_ON_TIME));
		when(provider.compute(eq(KpiMetric.MARKS_ENTRY_ON_TIME), eq(PERIOD), eq(3))).thenReturn(Map.of(1L, new MetricValue(50, 4)));
		when(provider.compute(eq(KpiMetric.MARKS_ENTRY_ON_TIME), eq(PERIOD), eq(7))).thenReturn(Map.of(2L, new MetricValue(100, 4)));

		var rows = service.scorecard(FROM, TO).teachers();

		assertThat(rows).filteredOn(r -> r.person().getId() == 1L).singleElement().satisfies(r -> assertThat(r.overallScore()).isEqualTo(50.0));
		assertThat(rows).filteredOn(r -> r.person().getId() == 2L).singleElement().satisfies(r -> assertThat(r.overallScore()).isEqualTo(100.0));
		verify(provider, times(1)).compute(eq(KpiMetric.MARKS_ENTRY_ON_TIME), eq(PERIOD), eq(3));
		verify(provider, times(1)).compute(eq(KpiMetric.MARKS_ENTRY_ON_TIME), eq(PERIOD), eq(7));
	}

	@Test
	void aPersonWhoseDesignationIsInNoGroupOrWhoHasNoProfileIsInTheDefaultGroup() {
		Person noDesignation = person(1, "Anil", "Rao");
		Person unlisted = person(2, "Chitra", "Das");
		Person classOnly = person(3, "Dev", "Nair");
		StaffProfile p1 = profile(noDesignation, StaffProfileStatus.ACTIVE, null);
		StaffProfile p2 = profile(unlisted, StaffProfileStatus.ACTIVE, null);
		designate(p2, 99);
		teachers(classOnly);
		when(staffProfileRepository.findAll()).thenReturn(List.of(p1, p2));
		groups(config(5L, "Teachers", false, List.of(10L)), config(GROUP, "All staff", true, List.of()));

		KpiService.Scorecard scorecard = service.scorecard(FROM, TO);

		assertThat(scorecard.teachers()).hasSize(3).allSatisfy(r -> assertThat(r.groupName()).isEqualTo("All staff"));
		// Only groups with a listed person appear.
		assertThat(scorecard.groups()).extracting(KpiService.GroupMetrics::groupName).containsExactly("All staff");
	}

	@Test
	void aOnePersonScorecardHoldsJustThatPersonsGroup() {
		Person a = person(1, "Anil", "Rao");
		Person b = person(2, "Chitra", "Das");
		StaffProfile profileA = profile(a, StaffProfileStatus.ACTIVE, null);
		StaffProfile profileB = profile(b, StaffProfileStatus.ACTIVE, null);
		designate(profileA, 10);
		when(staffProfileRepository.findAll()).thenReturn(List.of(profileA, profileB));
		when(staffProfileRepository.findByPersonId(any())).thenReturn(Optional.empty());
		groups(config(5L, "Teachers", false, List.of(10L)), config(GROUP, "All staff", true, List.of()));

		KpiService.Scorecard scorecard = service.scorecardFor(2L, FROM, TO);

		assertThat(scorecard.teachers()).singleElement().satisfies(r -> assertThat(r.groupName()).isEqualTo("All staff"));
		assertThat(scorecard.groups()).extracting(KpiService.GroupMetrics::groupName).containsExactly("All staff");
	}
}
