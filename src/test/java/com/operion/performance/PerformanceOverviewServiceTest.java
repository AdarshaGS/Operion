package com.operion.performance;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.operion.attendance.AttendanceStatus;
import com.operion.attendance.StaffAttendance;
import com.operion.attendance.StaffAttendanceRepository;
import com.operion.authorization.CampusScope;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.Department;
import com.operion.organisation.Designation;
import com.operion.performance.PerformanceOverviewService.ReviewStatus;
import com.operion.performance.PerformanceOverviewService.StaffRow;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.json.JsonMapper;

/** What the dashboard reports for a cycle, with every repository mocked: statuses, averages, grouping and the cycle boundary. */
class PerformanceOverviewServiceTest {

	private final AppraisalCycleRepository cycleRepository = mock(AppraisalCycleRepository.class);
	private final TeacherFeedbackRepository feedbackRepository = mock(TeacherFeedbackRepository.class);
	private final TeacherGoalRepository goalRepository = mock(TeacherGoalRepository.class);
	private final StaffProfileRepository staffProfileRepository = mock(StaffProfileRepository.class);
	private final StaffAttendanceRepository attendanceRepository = mock(StaffAttendanceRepository.class);
	private final PersonRepository personRepository = mock(PersonRepository.class);
	private final KpiService kpiService = mock(KpiService.class);
	private final StaffAttendanceKpiProvider attendanceProvider = mock(StaffAttendanceKpiProvider.class);
	private final CampusScope campusScope = mock(CampusScope.class);
	private final AppraisalResultRepository resultRepository = mock(AppraisalResultRepository.class);
	private final AppraisalResultStore resultStore = new AppraisalResultStore(resultRepository, JsonMapper.builder().build());
	private final ManagerRatingPolicy managerPolicy = mock(ManagerRatingPolicy.class);
	private final AppraisalGroupService groupService = mock(AppraisalGroupService.class);
	private final PerformanceOverviewService service = new PerformanceOverviewService(cycleRepository, feedbackRepository, goalRepository,
			staffProfileRepository, attendanceRepository, personRepository, kpiService, attendanceProvider, campusScope, resultStore,
			managerPolicy, groupService);

	private final LocalDate start = LocalDate.of(2026, 6, 1);
	private final LocalDate end = LocalDate.of(2026, 9, 30);
	private final AppraisalCycle cycle = new AppraisalCycle("Term 1", start, end);
	private final Person asha = person(1, "Asha", "Nair");
	private final Person ben = person(2, "Ben", "Kurian");
	private final Person chitra = person(3, "Chitra", "Rao");
	private final Person reviewer = person(9, "Head", "Teacher");

	private static Person person(long id, String first, String last) {
		Person person = mock(Person.class);
		when(person.getId()).thenReturn(id);
		when(person.getFirstName()).thenReturn(first);
		when(person.getLastName()).thenReturn(last);
		return person;
	}

	private static final long DEFAULT_GROUP = 1L;
	private static final KpiService.Definition PRESENCE = new KpiService.Definition(KpiMetric.STAFF_PRESENCE, true, 1, BigDecimal.valueOf(95), null);

	private static KpiService.TeacherRow scored(Person person, Double score) {
		return new KpiService.TeacherRow(person, DEFAULT_GROUP, "All staff", score, List.of());
	}

	private static KpiService.TeacherRow scored(Person person, long groupId, String groupName, Double score, int scoredCells) {
		return new KpiService.TeacherRow(person, groupId, groupName, score, java.util.stream.IntStream.range(0, scoredCells)
				.mapToObj(i -> new KpiService.Cell(KpiMetric.values()[i], 80.0, 10, 80.0, null)).toList());
	}

	/** A group as the directory holds it: {@code enabled} metrics switched on, the rest off. */
	private static AppraisalGroupService.GroupConfig config(Long id, String name, boolean isDefault, double minScore, int minMetrics,
			boolean requireRating, List<Long> designationIds, KpiService.Definition... enabled) {
		List<KpiService.Definition> all = java.util.Arrays.stream(KpiMetric.values()).map(m -> java.util.Arrays.stream(enabled)
				.filter(d -> d.metric() == m).findFirst().orElse(new KpiService.Definition(m, false, 1, BigDecimal.valueOf(m.defaultTarget()), m.defaultDays())))
				.toList();
		return new AppraisalGroupService.GroupConfig(new GroupRules(id, name, BigDecimal.valueOf(minScore), minMetrics, requireRating, null), isDefault,
				all, designationIds);
	}

	private static AppraisalGroupService.GroupConfig defaultConfig(KpiService.Definition... enabled) {
		return config(DEFAULT_GROUP, "All staff", true, 80, 1, false, List.of(), enabled);
	}

	private void directory(AppraisalGroupService.GroupConfig... groups) {
		when(groupService.directory()).thenReturn(AppraisalGroupService.Directory.of(List.of(groups)));
	}

	private static StaffProfile profile(Person person, String code, String designation, String department) {
		StaffProfile profile = mock(StaffProfile.class);
		Designation d = mock(Designation.class);
		when(d.getName()).thenReturn(designation);
		when(profile.getPerson()).thenReturn(person);
		when(profile.getEmployeeCode()).thenReturn(code);
		when(profile.getDesignation()).thenReturn(d);
		if (department != null) {
			Department dept = mock(Department.class);
			when(dept.getName()).thenReturn(department);
			when(profile.getDepartment()).thenReturn(dept);
		}
		return profile;
	}

	private void scorecard(KpiService.TeacherRow... rows) {
		directory(defaultConfig(PRESENCE));
		when(kpiService.scorecard(start, end, null)).thenReturn(new KpiService.Scorecard(start, end,
				List.of(new KpiService.GroupMetrics(DEFAULT_GROUP, "All staff", List.of(PRESENCE))), List.of(rows)));
	}

	@BeforeEach
	void wire() {
		ReflectionTestUtils.setField(cycle, "id", 1L);
		when(cycleRepository.findById(1L)).thenReturn(Optional.of(cycle));
		when(campusScope.allows(any())).thenReturn(true);
		directory(defaultConfig(PRESENCE));
		when(kpiService.selfScorecard(any(), any(), any())).thenReturn(new KpiService.Scorecard(start, end, List.of(), List.of()));
		when(resultRepository.saveAll(any())).thenAnswer(i -> i.getArgument(0));
		when(attendanceProvider.compute(any(), any(), any())).thenReturn(Map.of());
		when(staffProfileRepository.findAll()).thenReturn(List.of());
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of());
		when(goalRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of());
		when(attendanceRepository.findByAttendanceDateBetween(any(), any())).thenReturn(List.of());
	}

	@Test
	void aReviewIsCompleteOnlyWithAManagerRatingAndFinalOnlyOnceTheCycleCloses() {
		assertThat(PerformanceOverviewService.status(cycle, false)).isEqualTo(ReviewStatus.PENDING);
		assertThat(PerformanceOverviewService.status(cycle, true)).isEqualTo(ReviewStatus.REVIEWED);
		cycle.close();
		assertThat(PerformanceOverviewService.status(cycle, true)).isEqualTo(ReviewStatus.FINALIZED);
		assertThat(PerformanceOverviewService.status(cycle, false)).isEqualTo(ReviewStatus.NOT_REVIEWED);
	}

	@Test
	void closingIsBlockedByActiveStaffWithoutAManagerRatingInAnyCampus() {
		// Asha is rated, Ben has only a peer rating, Chitra none; the selected campus lists nobody.
		when(kpiService.rosterUnscoped()).thenReturn(Map.of(1L, asha, 2L, ben, 3L, chitra));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(
				new TeacherFeedback(cycle, asha, reviewer, FeedbackSource.MANAGER, 4, null),
				new TeacherFeedback(cycle, ben, reviewer, FeedbackSource.PEER, 4, null)));
		when(feedbackRepository.findAllRatedTeachers()).thenReturn(List.of(
				new TeacherFeedbackRepository.RatedTeacher(1L, 1L, FeedbackSource.MANAGER),
				new TeacherFeedbackRepository.RatedTeacher(1L, 2L, FeedbackSource.PEER)));
		when(cycleRepository.findAllByOrderByStartDateDescIdDesc()).thenReturn(List.of(cycle));

		assertThat(service.blockingClose(1L)).isEqualTo(2);
		assertThat(service.cycleSummaries(5L)).singleElement().satisfies(s -> assertThat(s.blockingClose()).isEqualTo(2));

		// Someone nobody may rate does not hold the cycle open.
		when(managerPolicy.withoutPossibleRater(any())).thenReturn(java.util.Set.of(3L));
		assertThat(service.blockingClose(1L)).isEqualTo(1);

		cycle.close();
		assertThat(service.cycleSummaries()).singleElement().satisfies(s -> assertThat(s.blockingClose()).isZero());
	}

	@Test
	void aSelfAppraisalAloneLeavesTheReviewPending() {
		scorecard(scored(asha, 70.0));
		when(feedbackRepository.findByCycleIdWithTeacher(1L))
				.thenReturn(List.of(new TeacherFeedback(cycle, asha, asha, FeedbackSource.SELF, 4, "ok")));

		var overview = service.overview(1L);

		assertThat(overview.staff()).singleElement().satisfies(row -> {
			assertThat(row.reviewStatus()).isEqualTo(ReviewStatus.PENDING);
			assertThat(row.selfAppraisalSubmitted()).isTrue();
			assertThat(row.managerRating()).isNull();
		});
		assertThat(overview.summary().pending()).isEqualTo(1);
		assertThat(overview.summary().completed()).isZero();
		assertThat(overview.summary().averageScore()).isNull();
	}

	@Test
	void theAverageCoversCompletedReviewsWithAScoreAndNeverCountsAMissingScoreAsZero() {
		scorecard(scored(asha, 80.0), scored(ben, null), scored(chitra, 40.0));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(
				new TeacherFeedback(cycle, asha, reviewer, FeedbackSource.MANAGER, 4, null),
				new TeacherFeedback(cycle, ben, reviewer, FeedbackSource.MANAGER, 2, null)));

		var summary = service.overview(1L).summary();

		assertThat(summary.totalStaff()).isEqualTo(3);
		assertThat(summary.completed()).isEqualTo(2);
		assertThat(summary.pending()).isEqualTo(1);
		// Ben is complete but has no score and Chitra has a score but no review: only Asha counts.
		assertThat(summary.averageScore()).isEqualTo(80.0);
		assertThat(summary.scoredCount()).isEqualTo(1);
		assertThat(summary.averageManagerRating()).isEqualTo(3.0);
	}

	@Test
	void everythingIsReadForTheSelectedCyclesDatesAndId() {
		scorecard(scored(asha, 50.0));

		service.overview(1L);

		verify(kpiService).scorecard(start, end, null);
		verify(feedbackRepository).findByCycleIdWithTeacher(1L);
		verify(goalRepository).findByCycleIdWithTeacher(1L);
	}

	@Test
	void rowsCarryTheProfileDetailsAndAreListedAlphabetically() {
		scorecard(scored(asha, 90.0), scored(ben, 60.0), scored(chitra, null));
		List<StaffProfile> profiles = List.of(profile(asha, "EMP-001", "Senior Teacher", "Science"), profile(ben, "EMP-002", "Teacher", null));
		when(staffProfileRepository.findAll()).thenReturn(profiles);

		var overview = service.overview(1L);

		assertThat(overview.staff()).extracting(r -> r.name()).containsExactly("Asha Nair", "Ben Kurian", "Chitra Rao");
		assertThat(overview.staff().get(0).employeeCode()).isEqualTo("EMP-001");
		assertThat(overview.staff().get(0).designation()).isEqualTo("Senior Teacher");
		assertThat(overview.staff().get(0).department()).isEqualTo("Science");
		assertThat(overview.staff().get(1).department()).isNull();
		assertThat(overview.staff().get(2).employeeCode()).isNull();
	}

	@Test
	void departmentAveragesIgnoreUnscoredStaff() {
		scorecard(scored(asha, 90.0), scored(ben, 60.0), scored(chitra, null));
		List<StaffProfile> profiles = List.of(profile(asha, "EMP-001", "Senior Teacher", "Science"), profile(ben, "EMP-002", "Teacher", null));
		when(staffProfileRepository.findAll()).thenReturn(profiles);

		var departments = service.overview(1L).insights().departments();

		assertThat(departments).extracting(d -> d.department()).containsExactly(PerformanceOverviewService.NO_DEPARTMENT, "Science");
		var none = departments.get(0);
		assertThat(none.staff()).isEqualTo(2);
		assertThat(none.scored()).isEqualTo(1);
		assertThat(none.averageScore()).isEqualTo(60.0);
		assertThat(departments.get(1).averageScore()).isEqualTo(90.0);
	}

	@Test
	void unnamedOrProfilelessStaffNeverShowRawIdentifiers() {
		Person blank = person(4, null, "  ");
		scorecard(scored(blank, null));

		var row = service.overview(1L).staff().get(0);

		assertThat(row.name()).isEqualTo("Unnamed staff member");
		assertThat(row.employeeCode()).isNull();
		assertThat(row.designation()).isNull();
		assertThat(row.department()).isNull();
	}

	@Test
	void ratingDistributionAndGoalStatsCountOnlyWhatIsRecorded() {
		scorecard(scored(asha, 70.0));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(
				new TeacherFeedback(cycle, asha, reviewer, FeedbackSource.MANAGER, 4, null),
				new TeacherFeedback(cycle, asha, ben, FeedbackSource.PEER, 1, null),
				new TeacherFeedback(cycle, asha, asha, FeedbackSource.SELF, 5, null)));
		TeacherGoal achieved = new TeacherGoal(cycle, asha, "Reading club", null);
		achieved.markAs(GoalStatus.ACHIEVED);
		when(goalRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(achieved, new TeacherGoal(cycle, asha, "Mentoring", null)));

		var insights = service.overview(1L).insights();

		assertThat(insights.managerRatingCounts()).containsExactly(0, 0, 0, 1, 0);
		assertThat(insights.goals().total()).isEqualTo(2);
		assertThat(insights.goals().achieved()).isEqualTo(1);
		assertThat(insights.goals().open()).isEqualTo(1);
		assertThat(service.overview(1L).staff().get(0).goalsAchieved()).isEqualTo(1);
	}

	@Test
	void presenceTrendIsMonthlyAndTreatsLeaveAsNeitherPresentNorAbsent() {
		scorecard(scored(asha, 70.0));
		List<StaffAttendance> records = List.of(
				attendance(asha, LocalDate.of(2026, 6, 2), AttendanceStatus.PRESENT),
				attendance(asha, LocalDate.of(2026, 6, 3), AttendanceStatus.ABSENT),
				attendance(asha, LocalDate.of(2026, 6, 4), AttendanceStatus.LEAVE),
				attendance(asha, LocalDate.of(2026, 7, 1), AttendanceStatus.LATE),
				attendance(ben, LocalDate.of(2026, 7, 1), AttendanceStatus.ABSENT));
		when(attendanceRepository.findByAttendanceDateBetween(start, end)).thenReturn(records);

		var trend = service.overview(1L).insights().presenceTrend();

		// Ben is not in the cycle's roster, so July is Asha's single (late, still attended) day.
		assertThat(trend).extracting(p -> p.month()).containsExactly("2026-06", "2026-07");
		assertThat(trend.get(0).presencePercent()).isEqualTo(50.0);
		assertThat(trend.get(0).sample()).isEqualTo(2);
		assertThat(trend.get(1).presencePercent()).isEqualTo(100.0);
	}

	@Test
	void presenceTargetIsOnlyReportedWhenThePresenceMetricIsSwitchedOn() {
		scorecard(scored(asha, 70.0));
		assertThat(service.overview(1L).presenceTarget()).isEqualTo(95.0);

		directory(defaultConfig());
		assertThat(service.overview(1L).presenceTarget()).isNull();
	}

	@Test
	void cycleSummariesCountManagerReviewsAgainstTheRosterAndAnyoneAlreadyRatedOrWithAGoal() {
		when(kpiService.roster(null)).thenReturn(Map.of(1L, asha, 2L, ben));
		when(cycleRepository.findAllByOrderByStartDateDescIdDesc()).thenReturn(List.of(cycle));
		// Chitra has since left, but was rated in this cycle; Ben only self-rated; Dev only has a goal.
		when(feedbackRepository.findAllRatedTeachers()).thenReturn(List.of(
				new TeacherFeedbackRepository.RatedTeacher(1L, 1L, FeedbackSource.MANAGER),
				new TeacherFeedbackRepository.RatedTeacher(1L, 3L, FeedbackSource.MANAGER),
				new TeacherFeedbackRepository.RatedTeacher(1L, 2L, FeedbackSource.SELF)));
		when(goalRepository.findAllGoalTeachers()).thenReturn(List.of(new TeacherGoalRepository.GoalTeacher(1L, 4L)));

		var summary = service.cycleSummaries().get(0);

		assertThat(summary.staffCount()).isEqualTo(4);
		assertThat(summary.completed()).isEqualTo(2);
		assertThat(summary.pending()).isEqualTo(2);
	}

	@Test
	void summariesAndOverviewAgreeOnWhoIsInAnOpenCycleForACampus() {
		StaffProfile onCampus = profile(asha, "A", "Teacher", null);
		StaffProfile otherCampus = profile(ben, "B", "Teacher", null);
		campus(onCampus, 10L);
		campus(otherCampus, 20L);
		when(staffProfileRepository.findAll()).thenReturn(List.of(onCampus, otherCampus));
		scorecardForCampus(10L, scored(asha, 70.0), scored(chitra, null));
		when(kpiService.roster(10L)).thenReturn(Map.of(1L, asha, 3L, chitra));
		when(cycleRepository.findAllByOrderByStartDateDescIdDesc()).thenReturn(List.of(cycle));
		// Ben (campus 20) has a rating in this cycle but is not on the requested campus.
		when(feedbackRepository.findAllRatedTeachers()).thenReturn(List.of(new TeacherFeedbackRepository.RatedTeacher(1L, 2L, FeedbackSource.MANAGER)));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(new TeacherFeedback(cycle, ben, reviewer, FeedbackSource.MANAGER, 4, null)));

		var overview = service.overview(1L, 10L);
		var summary = service.cycleSummaries(10L).get(0);

		assertThat(overview.staff()).extracting(StaffRow::personId).containsExactlyInAnyOrder(1L, 3L);
		assertThat(summary.staffCount()).isEqualTo(overview.summary().totalStaff()).isEqualTo(2);
		assertThat(summary.completed()).isEqualTo(overview.summary().completed()).isZero();
	}

	@Test
	void aCampusTiedCallerDoesNotSeeStaffOfOtherCampusesWhoOnlyHaveARating() {
		StaffProfile otherCampus = profile(ben, "B", "Teacher", null);
		campus(otherCampus, 20L);
		when(staffProfileRepository.findAll()).thenReturn(List.of(otherCampus));
		when(campusScope.allows(20L)).thenReturn(false);
		scorecard(scored(asha, 70.0));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(new TeacherFeedback(cycle, ben, reviewer, FeedbackSource.MANAGER, 4, null)));

		assertThat(service.overview(1L).staff()).extracting(StaffRow::personId).containsExactly(1L);
	}

	@Test
	void closingFreezesOneRowPerPersonAndAClosedCycleIsThenReadFromThoseRows() {
		StaffProfile ashaProfile = profile(asha, "EMP-001", "Senior Teacher", "Science");
		when(staffProfileRepository.findAll()).thenReturn(List.of(ashaProfile));
		when(kpiService.scorecardUnscoped(start, end)).thenReturn(new KpiService.Scorecard(start, end,
				List.of(new KpiService.GroupMetrics(DEFAULT_GROUP, "All staff", List.of(PRESENCE))),
				List.of(new KpiService.TeacherRow(asha, DEFAULT_GROUP, "All staff", 80.0,
						List.of(new KpiService.Cell(KpiMetric.STAFF_PRESENCE, 76.0, 20, 80.0, null))))));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(
				new TeacherFeedback(cycle, asha, reviewer, FeedbackSource.MANAGER, 4, null)));
		when(attendanceProvider.compute(any(), any(), any())).thenReturn(Map.of(1L, new MetricValue(76.0, 20)));
		cycle.close();

		service.freeze(cycle);

		var saved = org.mockito.ArgumentCaptor.forClass(List.class);
		verify(resultRepository).saveAll(saved.capture());
		@SuppressWarnings("unchecked")
		List<AppraisalResult> results = saved.getValue();
		assertThat(results).singleElement().satisfies(r -> {
			assertThat(r.getPersonId()).isEqualTo(1L);
			assertThat(r.getOverallScore()).isEqualTo(80.0);
			assertThat(r.getManagerRating()).isEqualTo(4.0);
			assertThat(r.getPresenceSample()).isEqualTo(20);
			assertThat(r.getEmployeeCode()).isEqualTo("EMP-001");
			assertThat(r.getDepartment()).isEqualTo("Science");
		});

		// Later the live numbers move completely; the closed cycle still reports what was frozen.
		when(resultRepository.findByCycleId(1L)).thenReturn(results);
		when(staffProfileRepository.findAll()).thenReturn(List.of());
		when(kpiService.scorecard(start, end, null)).thenReturn(new KpiService.Scorecard(start, end, List.of(), List.of(scored(asha, 10.0))));
		directory(defaultConfig());

		var overview = service.overview(1L);

		assertThat(overview.staff()).singleElement().satisfies(row -> {
			assertThat(row.overallScore()).isEqualTo(80.0);
			assertThat(row.employeeCode()).isEqualTo("EMP-001");
			assertThat(row.reviewStatus()).isEqualTo(ReviewStatus.FINALIZED);
		});
		assertThat(overview.presenceTarget()).isEqualTo(95.0);
		assertThat(overview.metricsConfigured()).isTrue();
	}

	@Test
	void aClosedResultIsShownWhereThePersonWorksNowNotWhereTheyWorkedAtClose() {
		StaffProfile moved = profile(asha, "A", "Teacher", null);
		campus(moved, 10L);
		when(staffProfileRepository.findAll()).thenReturn(List.of(moved));
		when(kpiService.scorecardUnscoped(start, end)).thenReturn(new KpiService.Scorecard(start, end, List.of(), List.of(scored(asha, 80.0))));
		cycle.close();
		service.freeze(cycle);
		var saved = org.mockito.ArgumentCaptor.forClass(List.class);
		verify(resultRepository).saveAll(saved.capture());
		@SuppressWarnings("unchecked")
		List<AppraisalResult> results = saved.getValue();
		when(resultRepository.findByCycleId(1L)).thenReturn(results);
		when(cycleRepository.findAllByOrderByStartDateDescIdDesc()).thenReturn(List.of(cycle));

		campus(moved, 20L);

		assertThat(service.overview(1L, 10L).staff()).isEmpty();
		assertThat(service.overview(1L, 20L).staff()).extracting(StaffRow::personId).containsExactly(1L);
		assertThat(service.cycleSummaries(10L).get(0).staffCount()).isZero();
		assertThat(service.cycleSummaries(20L).get(0).staffCount()).isEqualTo(1);

		// Without a profile there is no current campus, so the one stored at close decides.
		when(staffProfileRepository.findAll()).thenReturn(List.of());
		assertThat(service.overview(1L, 10L).staff()).hasSize(1);
		assertThat(service.overview(1L, 20L).staff()).isEmpty();
	}

	@Test
	void anOldClosedCycleWithNoStoredRowsKeepsTheLiveCalculation() {
		scorecard(scored(asha, 66.0));
		cycle.close();
		when(resultRepository.findByCycleId(1L)).thenReturn(List.of());

		assertThat(service.overview(1L).staff()).singleElement().satisfies(row -> {
			assertThat(row.overallScore()).isEqualTo(66.0);
			assertThat(row.reviewStatus()).isEqualTo(ReviewStatus.NOT_REVIEWED);
		});
	}

	@Test
	void staffInfoCarriesTheManagerRuleForTheCallerAndTheReportingManagersName() {
		StaffProfile ashaProfile = profile(asha, "EMP-001", "Teacher", null);
		StaffProfile boss = profile(reviewer, "EMP-009", "Head", null);
		when(ashaProfile.getReportingManager()).thenReturn(boss);
		when(ashaProfile.getId()).thenReturn(55L);
		when(staffProfileRepository.findByPersonId(1L)).thenReturn(Optional.of(ashaProfile));
		when(personRepository.findById(1L)).thenReturn(Optional.of(asha));
		when(managerPolicy.callerMayRate(1L)).thenReturn(true);

		var info = service.staffInfo(1L, 1L);

		assertThat(info.canRateAsManager()).isTrue();
		assertThat(info.reportingManagerName()).isEqualTo("Head Teacher");
		assertThat(info.staffProfileId()).isEqualTo(55L);
		assertThat(info.acknowledgedAt()).isNull();
		verify(kpiService).requireVisible(1L);
	}

	private static void campus(StaffProfile profile, long campusId) {
		com.operion.organisation.Campus campus = mock(com.operion.organisation.Campus.class);
		when(campus.getId()).thenReturn(campusId);
		when(profile.getCampus()).thenReturn(campus);
	}

	private void scorecardForCampus(Long campusId, KpiService.TeacherRow... rows) {
		directory(defaultConfig(PRESENCE));
		when(kpiService.scorecard(start, end, campusId)).thenReturn(new KpiService.Scorecard(start, end,
				List.of(new KpiService.GroupMetrics(DEFAULT_GROUP, "All staff", List.of(PRESENCE))), List.of(rows)));
	}

	private static StaffAttendance attendance(Person person, LocalDate date, AttendanceStatus status) {
		StaffAttendance record = mock(StaffAttendance.class);
		when(record.getPerson()).thenReturn(person);
		when(record.getAttendanceDate()).thenReturn(date);
		when(record.getAttendanceStatus()).thenReturn(status);
		return record;
	}

	// ---- groups and eligibility ------------------------------------------------------------------------------

	private static final long TEACHERS = 2L;

	private void twoGroups(Double teachersPresenceTarget, Double defaultPresenceTarget) {
		KpiService.Definition t = new KpiService.Definition(KpiMetric.STAFF_PRESENCE, teachersPresenceTarget != null, 1,
				BigDecimal.valueOf(teachersPresenceTarget == null ? 95 : teachersPresenceTarget), null);
		KpiService.Definition d = new KpiService.Definition(KpiMetric.STAFF_PRESENCE, defaultPresenceTarget != null, 1,
				BigDecimal.valueOf(defaultPresenceTarget == null ? 95 : defaultPresenceTarget), null);
		directory(config(TEACHERS, "Teachers", false, 80, 2, false, List.of(10L), t), config(DEFAULT_GROUP, "All staff", true, 80, 1, false, List.of(), d));
	}

	private void liveScorecard(KpiService.TeacherRow... rows) {
		when(kpiService.scorecard(start, end, null)).thenReturn(new KpiService.Scorecard(start, end, List.of(), List.of(rows)));
	}

	private StaffRow row(PerformanceOverviewService.Overview overview, long personId) {
		return overview.staff().stream().filter(r -> r.personId() == personId).findFirst().orElseThrow();
	}

	@Test
	void anOpenCycleJudgesEachPersonAgainstTheirOwnGroupsRulesAndNamesWhatIsMissing() {
		twoGroups(95.0, 95.0);
		liveScorecard(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(ben, TEACHERS, "Teachers", 90.0, 1), scored(chitra, DEFAULT_GROUP, "All staff", 70.0, 1));

		var overview = service.overview(1L);

		assertThat(row(overview, 1)).satisfies(r -> {
			assertThat(r.eligible()).isTrue();
			assertThat(r.reasons()).isEmpty();
			assertThat(r.groupName()).isEqualTo("Teachers");
			assertThat(r.scoredMetrics()).isEqualTo(2);
		});
		assertThat(row(overview, 2).eligible()).isFalse();
		assertThat(row(overview, 2).reasons()).containsExactly("1 metric has a score, needs 2");
		assertThat(row(overview, 3).reasons()).containsExactly("Score 70.0%, needs 80%");
		assertThat(overview.summary().eligible()).isEqualTo(1);
		assertThat(overview.groups()).extracting(PerformanceOverviewService.GroupSummary::name).containsExactly("Teachers", "All staff");
	}

	@Test
	void aNotEligiblePersonWithTheHighestScoreIsNotTheTopPerformer() {
		twoGroups(95.0, 95.0);
		liveScorecard(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(ben, TEACHERS, "Teachers", 99.0, 1));

		var overview = service.overview(1L);

		assertThat(row(overview, 1).topPerformer()).isTrue();
		assertThat(row(overview, 2).topPerformer()).isFalse();
	}

	@Test
	void theTopPerformerIsPerGroupAndTiesAreAllMarkedOnTheShownScore() {
		twoGroups(95.0, 95.0);
		Person dev = person(4, "Dev", "Nair");
		Person esha = person(5, "Esha", "Das");
		// 80.04 and 79.96 both show as 80.0 on screen, so they tie; Chitra tops her own group at 91.
		liveScorecard(scored(asha, TEACHERS, "Teachers", 80.04, 2), scored(ben, TEACHERS, "Teachers", 79.96, 2),
				scored(dev, TEACHERS, "Teachers", 70.0, 2), scored(chitra, DEFAULT_GROUP, "All staff", 91.0, 1), scored(esha, DEFAULT_GROUP, "All staff", 85.0, 1));

		var overview = service.overview(1L);

		assertThat(overview.staff()).filteredOn(StaffRow::topPerformer).extracting(StaffRow::personId).containsExactlyInAnyOrder(1L, 2L, 3L);
		assertThat(row(overview, 5).topPerformer()).isFalse();
	}

	@Test
	void aMissingManagerRatingIsAReasonWhenTheGroupRequiresOne() {
		directory(config(DEFAULT_GROUP, "All staff", true, 80, 1, true, List.of(), PRESENCE));
		liveScorecard(scored(asha, DEFAULT_GROUP, "All staff", 85.0, 1));

		assertThat(service.overview(1L).staff()).singleElement().satisfies(r -> assertThat(r.reasons()).contains("No manager rating"));
	}

	@Test
	void theOverviewPresenceTargetIsReturnedOnlyWhenEveryListedGroupAgrees() {
		twoGroups(95.0, 95.0);
		liveScorecard(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(chitra, DEFAULT_GROUP, "All staff", 70.0, 1));
		assertThat(service.overview(1L).presenceTarget()).isEqualTo(95.0);

		twoGroups(90.0, 95.0);
		assertThat(service.overview(1L).presenceTarget()).isNull();

		// A group nobody is listed in does not count against the others.
		liveScorecard(scored(chitra, DEFAULT_GROUP, "All staff", 70.0, 1));
		assertThat(service.overview(1L).presenceTarget()).isEqualTo(95.0);
	}

	@Test
	void staffInfoUsesThePersonsOwnGroupForTheTargetAndEligibility() {
		twoGroups(90.0, 95.0);
		StaffProfile ashaProfile = profile(asha, "EMP-001", "Teacher", null);
		when(ashaProfile.getDesignation().getId()).thenReturn(10L);
		when(staffProfileRepository.findByPersonId(1L)).thenReturn(Optional.of(ashaProfile));
		when(personRepository.findById(1L)).thenReturn(Optional.of(asha));
		when(kpiService.selfScorecard(1L, start, end)).thenReturn(new KpiService.Scorecard(start, end, List.of(),
				List.of(scored(asha, TEACHERS, "Teachers", 85.0, 2))));

		var info = service.staffInfo(1L, 1L);

		assertThat(info.groupName()).isEqualTo("Teachers");
		assertThat(info.presenceTarget()).isEqualTo(90.0);
		assertThat(info.eligible()).isTrue();
		assertThat(info.reasons()).isEmpty();
	}

	/** Closes the cycle with the given scorecard and returns what was stored. */
	@SuppressWarnings("unchecked")
	private List<AppraisalResult> closeWith(KpiService.TeacherRow... rows) {
		when(kpiService.scorecardUnscoped(start, end)).thenReturn(new KpiService.Scorecard(start, end, List.of(), List.of(rows)));
		cycle.close();
		service.freeze(cycle);
		var saved = org.mockito.ArgumentCaptor.forClass(List.class);
		verify(resultRepository).saveAll(saved.capture());
		return saved.getValue();
	}

	@Test
	void settingsChangedAfterCloseDoNotMoveAClosedCycle() {
		twoGroups(95.0, 95.0);
		List<AppraisalResult> results = closeWith(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(ben, TEACHERS, "Teachers", 79.0, 2));

		// Afterwards the group's rules are made much stricter and the live scores collapse.
		directory(config(TEACHERS, "Strict teachers", false, 99, 2, true, List.of(10L), PRESENCE), defaultConfig());
		when(kpiService.scorecard(start, end, null)).thenReturn(new KpiService.Scorecard(start, end, List.of(),
				List.of(scored(asha, TEACHERS, "Strict teachers", 10.0, 2))));
		when(resultRepository.findByCycleId(1L)).thenReturn(results);

		var overview = service.overview(1L);

		assertThat(row(overview, 1)).satisfies(r -> {
			assertThat(r.eligible()).isTrue();
			assertThat(r.groupName()).isEqualTo("Teachers");
			assertThat(r.overallScore()).isEqualTo(85.0);
			assertThat(r.topPerformer()).isTrue();
		});
		assertThat(row(overview, 2).eligible()).isFalse();
		assertThat(row(overview, 2).reasons()).containsExactly("Score 79.0%, needs 80%");
		assertThat(overview.groups()).singleElement().satisfies(g -> {
			assertThat(g.name()).isEqualTo("Teachers");
			assertThat(g.minScore()).isEqualByComparingTo("80");
		});
		assertThat(overview.presenceTarget()).isEqualTo(95.0);
	}

	private AppraisalResult oldResult(long personId) {
		AppraisalResult result = resultStore.newResult(1L, personId, 66.0, new MetricValue(76.0, 20), 4.0, "Asha Nair", "EMP-001", "Teacher", null,
				null, new AppraisalResultStore.Frozen(List.of(), List.of(), null, null));
		// Exactly what was stored before groups existed: no "group" and no "eligibility" key.
		ReflectionTestUtils.setField(result, "metricsJson", "{\"metrics\":[{\"metric\":\"STAFF_PRESENCE\",\"enabled\":true,\"weight\":1,"
				+ "\"target\":95,\"paramDays\":null}],\"cells\":[{\"metric\":\"STAFF_PRESENCE\",\"value\":76.0,\"sample\":20,"
				+ "\"score\":80.0,\"previous\":null}]}");
		return result;
	}

	@Test
	void aResultStoredBeforeGroupsExistedStillDecodesAndHasNoRecordedEligibility() {
		AppraisalResult old = oldResult(1L);

		var frozen = resultStore.decode(old);

		assertThat(frozen.metrics()).singleElement().satisfies(d -> assertThat(d.metric()).isEqualTo(KpiMetric.STAFF_PRESENCE));
		assertThat(frozen.cells()).singleElement().satisfies(c -> assertThat(c.score()).isEqualTo(80.0));
		assertThat(frozen.group()).isNull();
		assertThat(frozen.eligibility()).isNull();
	}

	@Test
	void aClosedCycleWithOnlyOldResultsShowsNoEligibilityAndNoTopPerformer() {
		cycle.close();
		when(resultRepository.findByCycleId(1L)).thenReturn(List.of(oldResult(1L)));
		when(resultRepository.findByCycleIdAndPersonId(1L, 1L)).thenReturn(Optional.of(oldResult(1L)));

		var overview = service.overview(1L);

		assertThat(overview.staff()).singleElement().satisfies(r -> {
			assertThat(r.eligible()).isNull();
			assertThat(r.reasons()).isEmpty();
			assertThat(r.topPerformer()).isFalse();
			assertThat(r.groupName()).isNull();
		});
		assertThat(overview.summary().eligible()).isZero();
		assertThat(overview.groups()).isEmpty();
		assertThat(overview.metricsConfigured()).isTrue();
		assertThat(overview.presenceTarget()).isEqualTo(95.0);
		assertThat(service.raiseBasis(1L, 1L).eligible()).isNull();
		assertThat(service.raiseBases(1L)).singleElement().satisfies(b -> assertThat(b.eligible()).isNull());
	}

	@Test
	void aClosedCycleWithNoStoredRowsAtAllHasNoRecordedEligibilityEither() {
		scorecard(scored(asha, 95.0));
		cycle.close();
		when(resultRepository.findByCycleId(1L)).thenReturn(List.of());

		assertThat(service.overview(1L).staff()).singleElement().satisfies(r -> {
			assertThat(r.eligible()).isNull();
			assertThat(r.topPerformer()).isFalse();
		});
	}

	@Test
	void raiseBasisIsTheMatchingRowOfRaiseBasesForOpenAndClosedCycles() {
		twoGroups(95.0, 95.0);
		when(kpiService.scorecardUnscoped(start, end)).thenReturn(new KpiService.Scorecard(start, end, List.of(),
				List.of(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(chitra, DEFAULT_GROUP, "All staff", 70.0, 1))));
		when(feedbackRepository.findByCycleIdWithTeacher(1L)).thenReturn(List.of(new TeacherFeedback(cycle, asha, reviewer, FeedbackSource.MANAGER, 4, null)));
		when(personRepository.findById(any())).thenAnswer(i -> Optional.of(asha));

		// open: judged live
		var open = service.raiseBases(1L);
		assertThat(open).hasSize(2);
		assertThat(open).allSatisfy(b -> assertThat(service.raiseBasis(1L, b.personId())).isEqualTo(b));
		assertThat(open.get(0)).satisfies(b -> {
			assertThat(b.closed()).isFalse();
			assertThat(b.managerRating()).isEqualTo(4.0);
			assertThat(b.eligible()).isTrue();
			assertThat(b.groupName()).isEqualTo("Teachers");
		});

		// closed: the stored results
		List<AppraisalResult> results = closeWith(scored(asha, TEACHERS, "Teachers", 85.0, 2), scored(chitra, DEFAULT_GROUP, "All staff", 70.0, 1));
		when(resultRepository.findByCycleId(1L)).thenReturn(results);
		results.forEach(r -> when(resultRepository.findByCycleIdAndPersonId(1L, r.getPersonId())).thenReturn(Optional.of(r)));
		var closed = service.raiseBases(1L);
		assertThat(closed).hasSize(2).allSatisfy(b -> {
			assertThat(b.closed()).isTrue();
			assertThat(service.raiseBasis(1L, b.personId())).isEqualTo(b);
		});
		assertThat(closed).filteredOn(b -> b.personId() == 3L).singleElement().satisfies(b -> {
			assertThat(b.eligible()).isFalse();
			assertThat(b.reasons()).containsExactly("Score 70.0%, needs 80%");
		});
	}
}
