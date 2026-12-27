package com.operion.performance;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import com.operion.attendance.StaffAttendance;
import com.operion.attendance.StaffAttendanceRepository;
import com.operion.authorization.CampusScope;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The administrator's view across a whole appraisal cycle: who is reviewed and who is still pending, the scores
 * the existing scorecard produces for the cycle's dates, and the roll-ups behind the insights. It adds no scoring
 * of its own - scores come from {@link KpiService}, ratings and goals from the stored rows.
 *
 * <p>The cycle model has no draft/submit/approve stages, so a review is "completed" exactly when a MANAGER rating
 * exists for the teacher in that cycle, and it is "final" once the cycle is closed (ratings can no longer change).
 * A cycle has no stored roster while it is open: the staff in it are everyone with an active or on-leave staff
 * profile, teachers with an active class assignment, plus anyone who already has a rating or goal in the cycle.
 *
 * <p>Closing a cycle freezes one {@link AppraisalResult} per person; a closed cycle is read from those rows, so
 * later changes to records, weights, targets or profiles do not move it. A cycle closed before results were stored
 * has no rows and keeps the live calculation. Goal outcomes always stay live.
 */
@Service
public class PerformanceOverviewService {

	static final String NO_DEPARTMENT = "No department assigned";

	public enum ReviewStatus {
		/** Open cycle, no manager rating yet. */
		PENDING,
		/** Open cycle, a manager rating is recorded. */
		REVIEWED,
		/** Closed cycle, reviewed - nothing can change any more. */
		FINALIZED,
		/** Closed cycle that ended without a manager rating. */
		NOT_REVIEWED;

		public boolean completed() {
			return this == REVIEWED || this == FINALIZED;
		}
	}

	public record StaffRow(Long personId, String name, String employeeCode, String designation, String department, Double presencePercent,
			Double overallScore, ReviewStatus reviewStatus, Double managerRating, boolean selfAppraisalSubmitted, int goalCount,
			int goalsAchieved, Instant lastUpdated, Long groupId, String groupName, int scoredMetrics, Boolean eligible, List<String> reasons,
			boolean topPerformer) {
	}

	/** {@code averageScore} covers completed reviews that have a score; staff without a score are left out, never counted as zero. */
	public record Summary(int totalStaff, int pending, int completed, Double averageScore, int scoredCount, Double averageManagerRating,
			int eligible) {
	}

	/** A group's rules as they apply to the cycle: live settings for an open cycle, the rules stored at close for a closed one. */
	public record GroupSummary(Long id, String name, BigDecimal minScore, int minMetrics, boolean requireManagerRating, BigDecimal raisePercent) {

		static GroupSummary of(GroupRules rules) {
			return new GroupSummary(rules.id(), rules.name(), rules.minScore(), rules.minMetrics(), rules.requireManagerRating(), rules.raisePercent());
		}
	}

	public record DepartmentScore(String department, int staff, int scored, Double averageScore) {
	}

	public record GoalStats(int total, int open, int achieved, int partlyAchieved, int missed) {
	}

	public record PresencePoint(String month, Double presencePercent, int sample) {
	}

	/** {@code managerRatingCounts} has one entry per rating 1..5, counting MANAGER ratings only so sources are not mixed. */
	public record Insights(List<DepartmentScore> departments, List<Integer> managerRatingCounts, GoalStats goals, List<PresencePoint> presenceTrend) {
	}

	public record Overview(AppraisalService.CycleView cycle, boolean metricsConfigured, Double presenceTarget, Summary summary,
			List<StaffRow> staff, Insights insights, List<GroupSummary> groups) {
	}

	/** The identity and presence block at the top of one teacher's appraisal. */
	public record StaffInfo(String name, String employeeCode, String designation, String department, Double presencePercent,
			int presenceSample, Double presenceTarget, ReviewStatus reviewStatus, Double managerRating, boolean canRateAsManager,
			String reportingManagerName, Long staffProfileId, Instant acknowledgedAt, String groupName, Boolean eligible, List<String> reasons) {
	}

	/**
	 * {@code blockingClose} is how many people still need a manager rating before the cycle can be closed: 0 once closed, and
	 * counted across all campuses, unlike the other figures.
	 */
	public record CycleSummary(AppraisalService.CycleView cycle, int staffCount, int completed, int pending, int blockingClose) {
	}

	/** One person on the live roster of a cycle. */
	private record Entry(Person person, StaffProfile profile, Double score, List<KpiService.Cell> cells, MetricValue presence,
			AppraisalGroupService.GroupConfig group) {
	}

	private record Live(KpiService.Scorecard scorecard, AppraisalGroupService.Directory directory, List<Entry> entries) {
	}

	/** One person as the overview and the raise lists see them, whether read live or from a frozen result. {@code eligibility} null = not recorded. */
	private record Subject(Long personId, String name, String code, String designation, String department, Long campusId, Double presence,
			Double score, int scoredMetrics, GroupRules group, EligibilityRule.Eligibility eligibility) {
	}

	private final AppraisalCycleRepository cycleRepository;
	private final TeacherFeedbackRepository feedbackRepository;
	private final TeacherGoalRepository goalRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final StaffAttendanceRepository attendanceRepository;
	private final PersonRepository personRepository;
	private final KpiService kpiService;
	private final StaffAttendanceKpiProvider attendanceProvider;
	private final CampusScope campusScope;
	private final AppraisalResultStore resultStore;
	private final ManagerRatingPolicy managerPolicy;
	private final AppraisalGroupService groupService;

	public PerformanceOverviewService(AppraisalCycleRepository cycleRepository, TeacherFeedbackRepository feedbackRepository,
			TeacherGoalRepository goalRepository, StaffProfileRepository staffProfileRepository,
			StaffAttendanceRepository attendanceRepository, PersonRepository personRepository, KpiService kpiService,
			StaffAttendanceKpiProvider attendanceProvider, CampusScope campusScope, AppraisalResultStore resultStore,
			ManagerRatingPolicy managerPolicy, AppraisalGroupService groupService) {
		this.cycleRepository = cycleRepository;
		this.feedbackRepository = feedbackRepository;
		this.goalRepository = goalRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.attendanceRepository = attendanceRepository;
		this.personRepository = personRepository;
		this.kpiService = kpiService;
		this.attendanceProvider = attendanceProvider;
		this.campusScope = campusScope;
		this.resultStore = resultStore;
		this.managerPolicy = managerPolicy;
		this.groupService = groupService;
	}

	@Transactional(readOnly = true)
	public Overview overview(Long cycleId) {
		return overview(cycleId, null);
	}

	/** {@code campusId} keeps staff of that campus plus org-wide staff; the caller's own campus limits apply either way. */
	@Transactional(readOnly = true)
	public Overview overview(Long cycleId, Long campusId) {
		AppraisalCycle cycle = cycle(cycleId);
		List<TeacherFeedback> feedback = feedbackRepository.findByCycleIdWithTeacher(cycleId);
		List<TeacherGoal> goals = goalRepository.findByCycleIdWithTeacher(cycleId);
		List<AppraisalResult> frozen = cycle.isOpen() ? List.of() : resultStore.forCycle(cycleId);

		Map<Long, List<TeacherFeedback>> feedbackByTeacher = feedback.stream().collect(Collectors.groupingBy(f -> f.getTeacher().getId()));
		Map<Long, List<TeacherGoal>> goalsByTeacher = goals.stream().collect(Collectors.groupingBy(g -> g.getTeacher().getId()));

		boolean metricsConfigured;
		Double presenceTarget;
		List<GroupSummary> groups;
		List<StaffRow> rows;
		if (frozen.isEmpty()) {
			Live live = live(cycle, feedback, goals, campusId, true);
			// A cycle closed before results were stored has no recorded eligibility, so only an open cycle is judged live.
			boolean judge = cycle.isOpen();
			rows = live.entries().stream().map(e -> staffRow(cycle, liveSubject(e, feedbackByTeacher.getOrDefault(e.person().getId(), List.of()), judge),
					feedbackByTeacher.getOrDefault(e.person().getId(), List.of()), goalsByTeacher.getOrDefault(e.person().getId(), List.of()))).toList();
			metricsConfigured = live.directory().groups().stream().anyMatch(g -> !g.enabledMetrics().isEmpty());
			Map<AppraisalGroupService.GroupConfig, Boolean> listed = new IdentityHashMap<>();
			live.entries().forEach(e -> listed.put(e.group(), true));
			List<AppraisalGroupService.GroupConfig> listedGroups = live.directory().groups().stream().filter(listed::containsKey).toList();
			presenceTarget = agreed((listedGroups.isEmpty() ? List.of(live.directory().fallback()) : listedGroups).stream()
					.map(AppraisalGroupService.GroupConfig::presenceTarget).toList());
			groups = judge ? listedGroups.stream().map(g -> GroupSummary.of(g.rules())).toList() : List.of();
		} else {
			Map<Long, StaffProfile> profiles = profilesByPerson();
			Map<Long, AppraisalResultStore.Frozen> decoded = new HashMap<>();
			frozen.forEach(r -> decoded.put(r.getPersonId(), resultStore.decode(r)));
			List<AppraisalResult> visible = frozen.stream().filter(r -> KpiService.visible(campusScope, currentCampusId(r, profiles), campusId)).toList();
			rows = visible.stream().map(r -> staffRow(cycle, frozenSubject(r, decoded.get(r.getPersonId())),
					feedbackByTeacher.getOrDefault(r.getPersonId(), List.of()), goalsByTeacher.getOrDefault(r.getPersonId(), List.of()))).toList();
			metricsConfigured = decoded.values().stream().anyMatch(f -> !f.metrics().isEmpty());
			List<AppraisalResultStore.Frozen> listed = (visible.isEmpty() ? frozen.subList(0, 1) : visible).stream()
					.map(r -> decoded.get(r.getPersonId())).toList();
			presenceTarget = agreed(listed.stream().map(f -> presenceTarget(f.metrics())).toList());
			groups = visible.stream().map(r -> decoded.get(r.getPersonId()).group()).filter(Objects::nonNull).distinct()
					.sorted(Comparator.comparing(GroupRules::name, String.CASE_INSENSITIVE_ORDER)).map(GroupSummary::of).toList();
		}
		rows = markTopPerformers(rows.stream().sorted(Comparator.comparing(StaffRow::name, String.CASE_INSENSITIVE_ORDER)).toList());

		Set<Long> rosterIds = rows.stream().map(StaffRow::personId).collect(Collectors.toSet());
		List<TeacherFeedback> rosterFeedback = feedback.stream().filter(f -> rosterIds.contains(f.getTeacher().getId())).toList();
		List<TeacherGoal> rosterGoals = goals.stream().filter(g -> rosterIds.contains(g.getTeacher().getId())).toList();
		return new Overview(AppraisalService.CycleView.of(cycle), metricsConfigured, presenceTarget, summary(rows), rows,
				insights(cycle, rows, rosterFeedback, rosterGoals, rosterIds), groups);
	}

	/**
	 * Stores one result per person on the cycle's roster, as of now. Called by the close step in its own transaction,
	 * after the cycle is marked closed and while the cycle row is locked. Not limited by the caller's campuses.
	 */
	@Transactional
	public void freeze(AppraisalCycle cycle) {
		List<TeacherFeedback> feedback = feedbackRepository.findByCycleIdWithTeacher(cycle.getId());
		List<TeacherGoal> goals = goalRepository.findByCycleIdWithTeacher(cycle.getId());
		Live live = live(cycle, feedback, goals, null, false);
		Map<Long, List<TeacherFeedback>> feedbackByTeacher = feedback.stream().collect(Collectors.groupingBy(f -> f.getTeacher().getId()));
		List<AppraisalResult> results = live.entries().stream().map(e -> {
			Double rating = managerRating(feedbackByTeacher.getOrDefault(e.person().getId(), List.of()));
			EligibilityRule.Eligibility eligibility = EligibilityRule.evaluate(e.group().rules(), e.score(), scoredCells(e.cells()), rating);
			return resultStore.newResult(cycle.getId(), e.person().getId(), e.score(), e.presence(), rating, displayName(e.person()),
					e.profile() == null ? null : e.profile().getEmployeeCode(), designationOf(e.profile()), departmentOf(e.profile()),
					KpiService.campusId(e.profile()), new AppraisalResultStore.Frozen(e.group().enabledMetrics(), e.cells(), e.group().rules(), eligibility));
		}).toList();
		resultStore.saveAll(results);
	}

	/** One teacher's identity and presence for a cycle; staff without a staff profile still get a name. */
	@Transactional(readOnly = true)
	public StaffInfo staffInfo(Long cycleId, Long personId) {
		kpiService.requireVisible(personId);
		AppraisalCycle cycle = cycle(cycleId);
		Person person = personRepository.findById(personId).orElseThrow(() -> new IllegalArgumentException("No person with id " + personId));
		StaffProfile profile = staffProfileRepository.findByPersonId(personId).orElse(null);
		List<TeacherFeedback> given = feedbackRepository.findByCycleIdAndTeacherId(cycleId, personId);
		StaffProfile manager = profile == null ? null : profile.getReportingManager();
		String managerName = manager == null ? null : displayName(manager.getPerson());
		Long profileId = profile == null ? null : profile.getId();
		boolean canRate = cycle.isOpen() && managerPolicy.callerMayRate(personId);
		AppraisalResult row = cycle.isOpen() ? null : resultStore.forPerson(cycleId, personId).orElse(null);
		if (row != null) {
			Double rating = row.getManagerRating();
			AppraisalResultStore.Frozen frozen = resultStore.decode(row);
			EligibilityRule.Eligibility eligibility = frozen.eligibility();
			return new StaffInfo(row.getPersonName(), row.getEmployeeCode(), row.getDesignation(), row.getDepartment(),
					row.getPresencePercent(), row.getPresenceSample(), presenceTarget(frozen.metrics()),
					status(cycle, rating != null), rating, false, managerName, profileId, row.getAcknowledgedAt(),
					frozen.group() == null ? null : frozen.group().name(), eligibility == null ? null : eligibility.eligible(),
					eligibility == null ? List.of() : eligibility.reasons());
		}
		AppraisalGroupService.GroupConfig group = groupService.directory().forProfile(profile);
		EligibilityRule.Eligibility eligibility = null;
		if (cycle.isOpen()) {
			KpiService.TeacherRow scored = kpiService.selfScorecard(personId, cycle.getStartDate(), cycle.getEndDate()).teachers().stream()
					.findFirst().orElse(null);
			eligibility = EligibilityRule.evaluate(group.rules(), scored == null ? null : scored.overallScore(),
					scored == null ? 0 : scoredCells(scored.cells()), managerRating(given));
		}
		MetricValue presence = attendanceProvider
				.compute(KpiMetric.STAFF_PRESENCE, new KpiPeriod(cycle.getStartDate(), cycle.getEndDate()), null).get(personId);
		return new StaffInfo(displayName(person), profile == null ? null : profile.getEmployeeCode(), designationOf(profile),
				departmentOf(profile), presence == null ? null : presence.value(), presence == null ? 0 : presence.sample(),
				group.presenceTarget(), status(cycle, managerRating(given) != null), managerRating(given), canRate, managerName, profileId, null,
				group.rules().name(), eligibility == null ? null : eligibility.eligible(), eligibility == null ? List.of() : eligibility.reasons());
	}

	/**
	 * Everyone's stake in a raise for one cycle, in one pass: the stored results of a closed cycle, else the live roster. Not limited
	 * by campus (each row carries its campus for the caller to apply the caller's own limits). Open cycles are judged against the
	 * current group rules; a closed cycle without stored eligibility answers {@code eligible} null.
	 */
	@Transactional(readOnly = true)
	public List<AppraisalService.RaiseBasis> raiseBases(Long cycleId) {
		AppraisalCycle cycle = cycle(cycleId);
		List<AppraisalResult> frozen = cycle.isOpen() ? List.of() : resultStore.forCycle(cycleId);
		if (!frozen.isEmpty()) {
			return frozen.stream().map(r -> raiseBasis(cycle, frozenSubject(r, resultStore.decode(r)), r.getManagerRating())).toList();
		}
		List<TeacherFeedback> feedback = feedbackRepository.findByCycleIdWithTeacher(cycleId);
		List<TeacherGoal> goals = goalRepository.findByCycleIdWithTeacher(cycleId);
		Map<Long, List<TeacherFeedback>> feedbackByTeacher = feedback.stream().collect(Collectors.groupingBy(f -> f.getTeacher().getId()));
		return live(cycle, feedback, goals, null, false).entries().stream().map(e -> {
			List<TeacherFeedback> given = feedbackByTeacher.getOrDefault(e.person().getId(), List.of());
			return raiseBasis(cycle, liveSubject(e, given, cycle.isOpen()), managerRating(given));
		}).toList();
	}

	/** The same answer {@link #raiseBases(Long)} gives for this person; a person on no list (no profile, no result) is answered from their live ratings. */
	@Transactional(readOnly = true)
	public AppraisalService.RaiseBasis raiseBasis(Long cycleId, Long personId) {
		AppraisalCycle cycle = cycle(cycleId);
		AppraisalResult stored = cycle.isOpen() ? null : resultStore.forPerson(cycleId, personId).orElse(null);
		if (stored != null) {
			return raiseBasis(cycle, frozenSubject(stored, resultStore.decode(stored)), stored.getManagerRating());
		}
		AppraisalService.RaiseBasis listed = raiseBases(cycleId).stream().filter(b -> b.personId().equals(personId)).findFirst().orElse(null);
		if (listed != null) {
			return listed;
		}
		Person person = personRepository.findById(personId).orElseThrow(() -> new IllegalArgumentException("No person with id " + personId));
		StaffProfile profile = staffProfileRepository.findByPersonId(personId).orElse(null);
		Double rating = managerRating(feedbackRepository.findByCycleIdAndTeacherId(cycleId, personId));
		GroupRules rules = groupService.directory().forProfile(profile).rules();
		EligibilityRule.Eligibility eligibility = cycle.isOpen() ? EligibilityRule.evaluate(rules, null, 0, rating) : null;
		return raiseBasis(cycle, new Subject(personId, displayName(person), profile == null ? null : profile.getEmployeeCode(), designationOf(profile),
				departmentOf(profile), KpiService.campusId(profile), null, null, 0, rules, eligibility), rating);
	}

	private static AppraisalService.RaiseBasis raiseBasis(AppraisalCycle cycle, Subject s, Double managerRating) {
		return new AppraisalService.RaiseBasis(s.personId(), s.name(), s.code(), s.designation(), s.campusId(),
				s.group() == null ? null : s.group().name(), cycle.getName(), !cycle.isOpen(), managerRating,
				s.eligibility() == null ? null : s.eligibility().eligible(), s.eligibility() == null ? List.of() : s.eligibility().reasons(),
				s.group() == null ? null : s.group().raisePercent());
	}

	@Transactional(readOnly = true)
	public List<CycleSummary> cycleSummaries() {
		return cycleSummaries(null);
	}

	/**
	 * How many active staff, in all campuses, have no manager rating in this cycle yet. People who have left and anyone nobody may
	 * rate are not counted, as they could otherwise keep a cycle open for good.
	 */
	@Transactional(readOnly = true)
	public int blockingClose(Long cycleId) {
		Set<Long> rated = feedbackRepository.findByCycleIdWithTeacher(cycleId).stream().filter(f -> f.getSource() == FeedbackSource.MANAGER)
				.map(f -> f.getTeacher().getId()).collect(Collectors.toSet());
		return countUnrated(mustBeRated(profilesByPerson()), rated);
	}

	private Set<Long> mustBeRated(Map<Long, StaffProfile> profiles) {
		Set<Long> people = new HashSet<>(kpiService.rosterUnscoped().keySet());
		people.removeAll(managerPolicy.withoutPossibleRater(profiles));
		return people;
	}

	private static int countUnrated(Set<Long> people, Set<Long> rated) {
		return (int) people.stream().filter(id -> !rated.contains(id)).count();
	}

	/** Counts the same people as {@link #overview(Long, Long)} does for the same campus, so the two always agree. */
	@Transactional(readOnly = true)
	public List<CycleSummary> cycleSummaries(Long campusId) {
		Map<Long, StaffProfile> profiles = profilesByPerson();
		Set<Long> rosterBase = kpiService.roster(campusId).keySet();
		Map<Long, Set<Long>> extraByCycle = new HashMap<>();
		Map<Long, Set<Long>> managerRatedByCycle = new HashMap<>();
		for (TeacherFeedbackRepository.RatedTeacher rated : feedbackRepository.findAllRatedTeachers()) {
			extraByCycle.computeIfAbsent(rated.cycleId(), k -> new HashSet<>()).add(rated.teacherId());
			if (rated.source() == FeedbackSource.MANAGER) {
				managerRatedByCycle.computeIfAbsent(rated.cycleId(), k -> new HashSet<>()).add(rated.teacherId());
			}
		}
		for (TeacherGoalRepository.GoalTeacher goal : goalRepository.findAllGoalTeachers()) {
			extraByCycle.computeIfAbsent(goal.cycleId(), k -> new HashSet<>()).add(goal.teacherId());
		}
		List<AppraisalCycle> cycles = cycleRepository.findAllByOrderByStartDateDescIdDesc();
		Set<Long> mustBeRated = cycles.stream().anyMatch(AppraisalCycle::isOpen) ? mustBeRated(profiles) : Set.of();
		return cycles.stream().map(cycle -> {
			List<AppraisalResult> frozen = cycle.isOpen() ? List.of() : resultStore.forCycle(cycle.getId());
			int staff;
			int completed;
			if (frozen.isEmpty()) {
				Set<Long> people = new HashSet<>(rosterBase);
				extraByCycle.getOrDefault(cycle.getId(), Set.of()).stream()
						.filter(id -> KpiService.visible(campusScope, KpiService.campusId(profiles.get(id)), campusId)).forEach(people::add);
				staff = people.size();
				completed = (int) managerRatedByCycle.getOrDefault(cycle.getId(), Set.of()).stream().filter(people::contains).count();
			} else {
				List<AppraisalResult> visible = frozen.stream().filter(r -> KpiService.visible(campusScope, currentCampusId(r, profiles), campusId)).toList();
				staff = visible.size();
				completed = (int) visible.stream().filter(r -> r.getManagerRating() != null).count();
			}
			return new CycleSummary(AppraisalService.CycleView.of(cycle), staff, completed, staff - completed,
					cycle.isOpen() ? countUnrated(mustBeRated, managerRatedByCycle.getOrDefault(cycle.getId(), Set.of())) : 0);
		}).toList();
	}

	/** The cycle's people with their scores: the scorecard roster plus anyone who already has a rating or goal. */
	private Live live(AppraisalCycle cycle, List<TeacherFeedback> feedback, List<TeacherGoal> goals, Long campusId, boolean scoped) {
		KpiService.Scorecard scorecard = scoped ? kpiService.scorecard(cycle.getStartDate(), cycle.getEndDate(), campusId)
				: kpiService.scorecardUnscoped(cycle.getStartDate(), cycle.getEndDate());
		Map<Long, StaffProfile> profiles = profilesByPerson();
		CampusScope scope = scoped ? campusScope : null;
		Map<Long, Person> roster = new LinkedHashMap<>();
		Map<Long, KpiService.TeacherRow> scorecardRows = new HashMap<>();
		scorecard.teachers().forEach(t -> {
			roster.put(t.person().getId(), t.person());
			scorecardRows.put(t.person().getId(), t);
		});
		Stream.concat(feedback.stream().map(TeacherFeedback::getTeacher), goals.stream().map(TeacherGoal::getTeacher))
				.filter(p -> KpiService.visible(scope, KpiService.campusId(profiles.get(p.getId())), campusId))
				.forEach(p -> roster.putIfAbsent(p.getId(), p));
		Map<Long, MetricValue> presence = attendanceProvider.compute(KpiMetric.STAFF_PRESENCE,
				new KpiPeriod(cycle.getStartDate(), cycle.getEndDate()), null);
		AppraisalGroupService.Directory directory = groupService.directory();
		List<Entry> entries = roster.values().stream().map(person -> {
			KpiService.TeacherRow scored = scorecardRows.get(person.getId());
			StaffProfile profile = profiles.get(person.getId());
			return new Entry(person, profile, scored == null ? null : scored.overallScore(), scored == null ? List.of() : scored.cells(),
					presence.get(person.getId()), scored == null ? directory.forProfile(profile) : directory.forGroup(scored.groupId()));
		}).toList();
		return new Live(scorecard, directory, entries);
	}

	private Map<Long, StaffProfile> profilesByPerson() {
		return staffProfileRepository.findAll().stream().collect(Collectors.toMap(p -> p.getPerson().getId(), p -> p, (a, b) -> a));
	}

	/** Who may see a stored result follows where the person works now; the campus stored at close counts only when they have no profile any more. */
	private static Long currentCampusId(AppraisalResult result, Map<Long, StaffProfile> profiles) {
		StaffProfile profile = profiles.get(result.getPersonId());
		return profile == null ? result.getCampusId() : KpiService.campusId(profile);
	}

	private Subject liveSubject(Entry e, List<TeacherFeedback> feedback, boolean judge) {
		GroupRules rules = e.group().rules();
		int scored = scoredCells(e.cells());
		return new Subject(e.person().getId(), displayName(e.person()), e.profile() == null ? null : e.profile().getEmployeeCode(),
				designationOf(e.profile()), departmentOf(e.profile()), KpiService.campusId(e.profile()),
				e.presence() == null ? null : e.presence().value(), e.score(), scored, rules,
				judge ? EligibilityRule.evaluate(rules, e.score(), scored, managerRating(feedback)) : null);
	}

	private static Subject frozenSubject(AppraisalResult r, AppraisalResultStore.Frozen f) {
		return new Subject(r.getPersonId(), r.getPersonName(), r.getEmployeeCode(), r.getDesignation(), r.getDepartment(), r.getCampusId(),
				r.getPresencePercent(), r.getOverallScore(), scoredCells(f.cells()), f.group(), f.eligibility());
	}

	private static int scoredCells(List<KpiService.Cell> cells) {
		return (int) cells.stream().filter(c -> c.score() != null).count();
	}

	private static StaffRow staffRow(AppraisalCycle cycle, Subject s, List<TeacherFeedback> feedback, List<TeacherGoal> goals) {
		Double manager = managerRating(feedback);
		Instant lastUpdated = Stream.concat(feedback.stream().map(TeacherFeedback::getUpdatedAt), goals.stream().map(TeacherGoal::getUpdatedAt))
				.filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
		EligibilityRule.Eligibility eligibility = s.eligibility();
		return new StaffRow(s.personId(), s.name(), s.code(), s.designation(), s.department(), s.presence(), s.score(),
				status(cycle, manager != null), manager, feedback.stream().anyMatch(f -> f.getSource() == FeedbackSource.SELF), goals.size(),
				(int) goals.stream().filter(g -> g.getStatus() == GoalStatus.ACHIEVED).count(), lastUpdated,
				s.group() == null ? null : s.group().id(), s.group() == null ? null : s.group().name(), s.scoredMetrics(),
				eligibility == null ? null : eligibility.eligible(), eligibility == null ? List.of() : eligibility.reasons(), false);
	}

	/** In each group, the people with the highest shown (1-decimal) score among the eligible ones; ties are all marked. */
	private static List<StaffRow> markTopPerformers(List<StaffRow> rows) {
		Map<String, BigDecimal> best = new HashMap<>();
		for (StaffRow r : rows) {
			BigDecimal shown = Boolean.TRUE.equals(r.eligible()) ? EligibilityRule.shown(r.overallScore()) : null;
			if (shown != null) {
				best.merge(groupKey(r), shown, BigDecimal::max);
			}
		}
		return rows.stream().map(r -> {
			BigDecimal shown = Boolean.TRUE.equals(r.eligible()) ? EligibilityRule.shown(r.overallScore()) : null;
			boolean top = shown != null && shown.compareTo(best.get(groupKey(r))) == 0;
			return top ? new StaffRow(r.personId(), r.name(), r.employeeCode(), r.designation(), r.department(), r.presencePercent(),
					r.overallScore(), r.reviewStatus(), r.managerRating(), r.selfAppraisalSubmitted(), r.goalCount(), r.goalsAchieved(),
					r.lastUpdated(), r.groupId(), r.groupName(), r.scoredMetrics(), r.eligible(), r.reasons(), true) : r;
		}).toList();
	}

	private static String groupKey(StaffRow r) {
		return r.groupId() + "|" + r.groupName();
	}

	/** The one value every listed group agrees on, or null when they differ (or none tracks it). */
	private static Double agreed(List<Double> values) {
		Set<Double> distinct = new HashSet<>(values);
		return distinct.size() == 1 ? distinct.iterator().next() : null;
	}

	private static String designationOf(StaffProfile profile) {
		return profile == null || profile.getDesignation() == null ? null : profile.getDesignation().getName();
	}

	private static String departmentOf(StaffProfile profile) {
		return profile == null || profile.getDepartment() == null ? null : profile.getDepartment().getName();
	}

	private static Summary summary(List<StaffRow> rows) {
		int completed = (int) rows.stream().filter(r -> r.reviewStatus().completed()).count();
		List<Double> scored = rows.stream().filter(r -> r.reviewStatus().completed() && r.overallScore() != null).map(StaffRow::overallScore).toList();
		return new Summary(rows.size(), rows.size() - completed, completed, average(scored), scored.size(),
				average(rows.stream().map(StaffRow::managerRating).filter(Objects::nonNull).toList()),
				(int) rows.stream().filter(r -> Boolean.TRUE.equals(r.eligible())).count());
	}

	private Insights insights(AppraisalCycle cycle, List<StaffRow> rows, List<TeacherFeedback> feedback, List<TeacherGoal> goals,
			Set<Long> rosterIds) {
		// Departments share one set of metrics, weights and targets, so their averages are on the same scale.
		Map<String, List<StaffRow>> byDepartment = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
		rows.forEach(r -> byDepartment.computeIfAbsent(r.department() == null ? NO_DEPARTMENT : r.department(), k -> new ArrayList<>()).add(r));
		List<DepartmentScore> departments = byDepartment.entrySet().stream().map(e -> {
			List<Double> scored = e.getValue().stream().map(StaffRow::overallScore).filter(Objects::nonNull).toList();
			return new DepartmentScore(e.getKey(), e.getValue().size(), scored.size(), average(scored));
		}).toList();

		int[] counts = new int[TeacherFeedback.MAX_RATING];
		feedback.stream().filter(f -> f.getSource() == FeedbackSource.MANAGER).forEach(f -> counts[f.getRating() - 1]++);
		List<Integer> distribution = Arrays.stream(counts).boxed().toList();

		GoalStats goalStats = new GoalStats(goals.size(), count(goals, GoalStatus.OPEN), count(goals, GoalStatus.ACHIEVED),
				count(goals, GoalStatus.PARTLY_ACHIEVED), count(goals, GoalStatus.MISSED));
		return new Insights(departments, distribution, goalStats, presenceTrend(cycle, rosterIds));
	}

	/** Monthly presence for the cycle's staff, computed the same way as the presence metric and kept apart from the score. */
	private List<PresencePoint> presenceTrend(AppraisalCycle cycle, Set<Long> rosterIds) {
		Map<YearMonth, int[]> tally = new TreeMap<>();
		for (StaffAttendance a : attendanceRepository.findByAttendanceDateBetween(cycle.getStartDate(), cycle.getEndDate())) {
			if (!rosterIds.contains(a.getPerson().getId())) {
				continue;
			}
			boolean attended = StaffAttendanceKpiProvider.attended(a.getAttendanceStatus());
			if (attended || StaffAttendanceKpiProvider.isAbsent(a.getAttendanceStatus())) {
				int[] counts = tally.computeIfAbsent(YearMonth.from(a.getAttendanceDate()), k -> new int[2]);
				counts[1]++;
				if (attended) {
					counts[0]++;
				}
			}
		}
		return tally.entrySet().stream().map(e -> new PresencePoint(e.getKey().toString(), 100.0 * e.getValue()[0] / e.getValue()[1], e.getValue()[1])).toList();
	}

	/** The presence target in a stored metric set, or null when presence was not tracked. */
	private static Double presenceTarget(List<KpiService.Definition> definitions) {
		return definitions.stream().filter(d -> d.metric() == KpiMetric.STAFF_PRESENCE && d.enabled()).findFirst()
				.map(d -> d.target().doubleValue()).orElse(null);
	}

	static ReviewStatus status(AppraisalCycle cycle, boolean managerRated) {
		if (cycle.isOpen()) {
			return managerRated ? ReviewStatus.REVIEWED : ReviewStatus.PENDING;
		}
		return managerRated ? ReviewStatus.FINALIZED : ReviewStatus.NOT_REVIEWED;
	}

	private static Double managerRating(List<TeacherFeedback> feedback) {
		return average(feedback.stream().filter(f -> f.getSource() == FeedbackSource.MANAGER).map(f -> (double) f.getRating()).toList());
	}

	private static Double average(List<Double> values) {
		return values.isEmpty() ? null : values.stream().mapToDouble(Double::doubleValue).average().orElse(0);
	}

	private static int count(List<TeacherGoal> goals, GoalStatus status) {
		return (int) goals.stream().filter(g -> g.getStatus() == status).count();
	}

	private static String displayName(Person person) {
		String name = ((person.getFirstName() == null ? "" : person.getFirstName()) + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
		return name.isEmpty() ? "Unnamed staff member" : name;
	}

	private AppraisalCycle cycle(Long id) {
		return cycleRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No appraisal cycle with id " + id));
	}
}
