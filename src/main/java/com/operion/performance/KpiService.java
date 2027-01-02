package com.operion.performance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Staff scorecard, computed on read from existing records so it can never be stale. Only metrics the
 * organisation has switched on are measured. A person's overall score is the weighted average of the
 * scores they have data for - a metric with no records for them is left out, not counted as zero.
 *
 * <p>The people on it are everyone with an ACTIVE or ON_LEAVE staff profile plus teachers with an ACTIVE class
 * assignment. Outcome and teaching metrics simply have no value for the others. A requested campus keeps staff of
 * that campus plus org-wide staff, and the caller's own campus limits always apply on top (except for the
 * unscoped variants the system uses when it freezes a closed cycle).
 */
@Service
public class KpiService {

	/** One metric's configuration as the organisation currently has it (defaults when never configured). */
	public record Definition(KpiMetric metric, boolean enabled, int weight, BigDecimal target, Integer paramDays) {
	}

	/** {@code previous} is only filled for outcome metrics, which are scored against it. */
	public record Cell(KpiMetric metric, Double value, int sample, Double score, Double previous) {
	}

	/** {@code groupId} is null for the in-memory default group of an organisation that has no default row yet. */
	public record TeacherRow(Person person, Long groupId, String groupName, Double overallScore, List<Cell> cells) {
	}

	/** The enabled metrics one appraisal group is scored on. */
	public record GroupMetrics(Long groupId, String groupName, List<Definition> metrics) {
	}

	/** {@code groups} holds only groups that have at least one person in {@code teachers}. */
	public record Scorecard(LocalDate from, LocalDate to, List<GroupMetrics> groups, List<TeacherRow> teachers) {
	}

	/** One metric's requested configuration in a bulk save. */
	public record MetricUpdate(KpiMetric metric, boolean enabled, Integer weight, BigDecimal target, Integer days) {
	}

	/** A metric measured with one day threshold: computed once per scorecard however many groups use it. */
	private record Measure(KpiMetric metric, Integer days) {
	}

	/** The people a scorecard covers and the staff profile of each (none for a teacher known only by a class assignment). */
	private record Roster(Map<Long, Person> people, Map<Long, StaffProfile> profiles) {
	}

	private final KpiDefinitionRepository definitionRepository;
	private final TeacherAssignmentRepository assignmentRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final CampusScope campusScope;
	private final List<KpiMetricProvider> providers;
	private final AppraisalGroupService groupService;

	public KpiService(KpiDefinitionRepository definitionRepository, TeacherAssignmentRepository assignmentRepository,
			StaffProfileRepository staffProfileRepository, CampusScope campusScope, List<KpiMetricProvider> providers,
			AppraisalGroupService groupService) {
		this.definitionRepository = definitionRepository;
		this.assignmentRepository = assignmentRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.campusScope = campusScope;
		this.providers = providers;
		this.groupService = groupService;
	}

	/**
	 * Whether a staff member on {@code profileCampusId} is listed: the caller's campus limits apply when {@code scope}
	 * is given, and a requested campus keeps that campus plus org-wide staff (no campus).
	 */
	static boolean visible(CampusScope scope, Long profileCampusId, Long requestedCampusId) {
		if (scope != null && !scope.allows(profileCampusId)) {
			return false;
		}
		return requestedCampusId == null || profileCampusId == null || requestedCampusId.equals(profileCampusId);
	}

	static Long campusId(StaffProfile profile) {
		return profile == null || profile.getCampus() == null ? null : profile.getCampus().getId();
	}

	/** The people a cycle covers before ratings and goals are added, limited to the caller's campuses and the requested one. */
	@Transactional(readOnly = true)
	public Map<Long, Person> roster(Long campusId) {
		return buildRoster(campusId, campusScope).people();
	}

	/** The same people whatever the caller's campuses: closing a cycle must not depend on who closes it. */
	@Transactional(readOnly = true)
	public Map<Long, Person> rosterUnscoped() {
		return buildRoster(null, null).people();
	}

	private Roster buildRoster(Long campusId, CampusScope scope) {
		Map<Long, StaffProfile> profiles = new LinkedHashMap<>();
		staffProfileRepository.findAll().forEach(p -> profiles.putIfAbsent(p.getPerson().getId(), p));
		Map<Long, Person> roster = new LinkedHashMap<>();
		profiles.values().stream().filter(p -> p.getStatus() == StaffProfileStatus.ACTIVE || p.getStatus() == StaffProfileStatus.ON_LEAVE)
				.forEach(p -> roster.put(p.getPerson().getId(), p.getPerson()));
		assignmentRepository.findByStatus(TeacherAssignmentStatus.ACTIVE).stream().map(TeacherAssignment::getTeacherPerson)
				.forEach(p -> roster.putIfAbsent(p.getId(), p));
		roster.keySet().removeIf(id -> !visible(scope, campusId(profiles.get(id)), campusId));
		return new Roster(roster, profiles);
	}

	/** A person outside the caller's campuses answers exactly like a missing one (mapped to 404). */
	@Transactional(readOnly = true)
	public void requireVisible(Long personId) {
		StaffProfile profile = staffProfileRepository.findByPersonId(personId).orElse(null);
		if (profile != null && !campusScope.allows(campusId(profile))) {
			throw new IllegalArgumentException("No person with id " + personId);
		}
	}

	/** All 13 metrics as one group has them; a group with no stored rows (or no group row at all, id null) tracks nothing. */
	@Transactional(readOnly = true)
	public List<Definition> definitions(Long groupId) {
		return expand(groupId == null ? List.of() : definitionRepository.findByGroupId(groupId));
	}

	@Transactional
	public Definition configure(Long groupId, KpiMetric metric, boolean enabled, int weight, BigDecimal target, Integer paramDays) {
		KpiDefinition definition = definitionRepository.findByGroupIdAndMetric(groupId, metric).orElseGet(() -> new KpiDefinition(groupId, metric));
		definition.configure(enabled, weight, target, paramDays);
		KpiDefinition saved = definitionRepository.save(definition);
		return new Definition(saved.getMetric(), saved.isEnabled(), saved.getWeight(), saved.getTarget(), saved.getParamDays());
	}

	/**
	 * Saves every listed metric of one group in one transaction: if any metric is invalid, nothing is saved and the message
	 * names the metric. Metrics not listed keep their stored values.
	 */
	@Transactional
	public List<Definition> saveConfiguration(Long groupId, List<MetricUpdate> updates) {
		List<KpiDefinition> stored = definitionRepository.findByGroupId(groupId);
		List<KpiDefinition> prepared = prepare(groupId, stored, updates);
		definitionRepository.saveAll(prepared);
		return expand(merge(stored, prepared));
	}

	/** Checks the updates and applies them to the stored rows (or new ones); nothing is saved here. */
	static List<KpiDefinition> prepare(Long groupId, List<KpiDefinition> stored, List<MetricUpdate> updates) {
		Map<KpiMetric, KpiDefinition> byMetric = new EnumMap<>(KpiMetric.class);
		stored.forEach(d -> byMetric.put(d.getMetric(), d));
		Set<KpiMetric> seen = new HashSet<>();
		List<KpiDefinition> prepared = new ArrayList<>();
		for (MetricUpdate update : updates) {
			if (update.metric() == null || !seen.add(update.metric())) {
				throw new InvalidRequestException(update.metric() == null ? "A metric is missing" : update.metric().label() + " is listed twice");
			}
			if (update.weight() == null || update.target() == null) {
				throw new InvalidRequestException(update.metric().label() + ": a weight and a target are needed");
			}
			KpiDefinition definition = byMetric.getOrDefault(update.metric(), new KpiDefinition(groupId, update.metric()));
			try {
				definition.configure(update.enabled(), update.weight(), update.target(), update.days());
			} catch (InvalidRequestException e) {
				throw new InvalidRequestException(update.metric().label() + ": " + e.getMessage());
			}
			prepared.add(definition);
		}
		return prepared;
	}

	/** The stored rows with the prepared ones taking over their metrics. */
	static List<KpiDefinition> merge(List<KpiDefinition> stored, List<KpiDefinition> prepared) {
		Map<KpiMetric, KpiDefinition> byMetric = new EnumMap<>(KpiMetric.class);
		stored.forEach(d -> byMetric.put(d.getMetric(), d));
		prepared.forEach(d -> byMetric.put(d.getMetric(), d));
		return new ArrayList<>(byMetric.values());
	}

	/** Every metric, in declaration order, with defaults (not tracked) for those with no stored row. */
	static List<Definition> expand(List<KpiDefinition> stored) {
		Map<KpiMetric, KpiDefinition> byMetric = new EnumMap<>(KpiMetric.class);
		stored.forEach(d -> byMetric.put(d.getMetric(), d));
		List<Definition> all = new ArrayList<>();
		for (KpiMetric metric : KpiMetric.values()) {
			KpiDefinition d = byMetric.get(metric);
			all.add(d == null
					? new Definition(metric, false, KpiDefinition.DEFAULT_WEIGHT, BigDecimal.valueOf(metric.defaultTarget()), metric.defaultDays())
					: new Definition(metric, d.isEnabled(), d.getWeight(), d.getTarget(), d.getParamDays()));
		}
		return all;
	}

	/** The scorecard for the people the caller may see, optionally on one campus (plus org-wide staff). */
	@Transactional(readOnly = true)
	public Scorecard scorecard(LocalDate from, LocalDate to) {
		return scorecard(from, to, null);
	}

	@Transactional(readOnly = true)
	public Scorecard scorecard(LocalDate from, LocalDate to, Long campusId) {
		return build(from, to, buildRoster(campusId, campusScope));
	}

	/** Everyone, whatever the caller's campuses: for freezing a cycle at close, which must not depend on who closes it. */
	@Transactional(readOnly = true)
	public Scorecard scorecardUnscoped(LocalDate from, LocalDate to) {
		return build(from, to, buildRoster(null, null));
	}

	private Scorecard build(LocalDate from, LocalDate to, Roster roster) {
		if (to.isBefore(from)) {
			throw new InvalidRequestException("The period end cannot be before its start");
		}
		KpiPeriod period = new KpiPeriod(from, to);
		AppraisalGroupService.Directory directory = groupService.directory();
		Map<AppraisalGroupService.GroupConfig, List<Person>> byGroup = new IdentityHashMap<>();
		for (Person person : roster.people().values()) {
			byGroup.computeIfAbsent(directory.forProfile(roster.profiles().get(person.getId())), g -> new ArrayList<>()).add(person);
		}
		List<AppraisalGroupService.GroupConfig> used = directory.groups().stream().filter(byGroup::containsKey).toList();

		// One measurement per (metric, days), shared by every group that uses it.
		Map<Measure, Map<Long, MetricValue>> measured = new HashMap<>();
		Map<Measure, Map<Long, MetricValue>> baseline = new HashMap<>();
		for (AppraisalGroupService.GroupConfig group : used) {
			for (Definition definition : group.enabledMetrics()) {
				Measure key = new Measure(definition.metric(), definition.paramDays());
				if (measured.containsKey(key)) {
					continue;
				}
				KpiMetric metric = definition.metric();
				KpiMetricProvider provider = providers.stream().filter(p -> p.supports().contains(metric)).findFirst()
						.orElseThrow(() -> new IllegalStateException("No provider for metric " + metric));
				measured.put(key, provider.compute(metric, period, definition.paramDays()));
				if (metric.kind() == KpiMetric.Kind.OUTCOME) {
					baseline.put(key, provider.compute(metric, period.previous(), definition.paramDays()));
				}
			}
		}

		List<TeacherRow> rows = roster.people().values().stream()
				.sorted(Comparator.comparing(Person::getLastName, Comparator.nullsLast(String::compareToIgnoreCase))
						.thenComparing(Person::getFirstName, Comparator.nullsLast(String::compareToIgnoreCase)))
				.map(person -> row(person, directory.forProfile(roster.profiles().get(person.getId())), measured, baseline)).toList();
		List<GroupMetrics> groups = used.stream().map(g -> new GroupMetrics(g.rules().id(), g.rules().name(), g.enabledMetrics())).toList();
		return new Scorecard(from, to, groups, rows);
	}

	/** The scorecard narrowed to one person the caller may see; no row when that person is not on the roster. */
	@Transactional(readOnly = true)
	public Scorecard scorecardFor(Long personId, LocalDate from, LocalDate to) {
		requireVisible(personId);
		return selfScorecard(personId, from, to);
	}

	/** The scorecard narrowed to one person without any campus check: a person looking at their own result. */
	@Transactional(readOnly = true)
	public Scorecard selfScorecard(Long personId, LocalDate from, LocalDate to) {
		Scorecard all = scorecardUnscoped(from, to);
		List<TeacherRow> mine = all.teachers().stream().filter(t -> t.person().getId().equals(personId)).toList();
		return new Scorecard(all.from(), all.to(), all.groups().stream()
				.filter(g -> mine.stream().anyMatch(t -> Objects.equals(t.groupId(), g.groupId()) && Objects.equals(t.groupName(), g.groupName()))).toList(), mine);
	}

	private static TeacherRow row(Person person, AppraisalGroupService.GroupConfig group, Map<Measure, Map<Long, MetricValue>> measured,
			Map<Measure, Map<Long, MetricValue>> baseline) {
		List<Cell> cells = new ArrayList<>();
		double weightedScore = 0;
		int weightSum = 0;
		for (Definition definition : group.enabledMetrics()) {
			KpiMetric metric = definition.metric();
			Measure key = new Measure(metric, definition.paramDays());
			MetricValue value = measured.get(key).get(person.getId());
			if (value == null) {
				cells.add(new Cell(metric, null, 0, null, null));
				continue;
			}
			Double score;
			Double previous = null;
			if (metric.kind() == KpiMetric.Kind.OUTCOME) {
				MetricValue before = baseline.get(key).get(person.getId());
				previous = before == null ? null : before.value();
				score = previous == null || previous <= 0 ? null : Math.min(100.0, value.value() / previous * 100.0);
			} else {
				score = Math.min(100.0, value.value() / definition.target().doubleValue() * 100.0);
			}
			cells.add(new Cell(metric, value.value(), value.sample(), score, previous));
			if (score != null) {
				weightedScore += score * definition.weight();
				weightSum += definition.weight();
			}
		}
		return new TeacherRow(person, group.rules().id(), group.rules().name(), weightSum == 0 ? null : weightedScore / weightSum, cells);
	}
}
