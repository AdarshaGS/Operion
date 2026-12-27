package com.operion.performance;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.operion.audit.AuditLogService;
import com.operion.authorization.CampusScope;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.hr.StaffProfileStatus;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Appraisal groups: which designations belong together, the metrics they are scored on and the rules that make a person
 * eligible for a raise. Everyone whose designation is in no group, who has no designation or no staff profile, belongs to
 * the default group, so a person is always in exactly one group. Every lookup here is scoped to the caller's organisation
 * by the entities themselves.
 */
@Service
public class AppraisalGroupService {

	/** A group as the scoring and eligibility code needs it: its rules, all 13 metric settings and its designations. */
	public record GroupConfig(GroupRules rules, boolean isDefault, List<KpiService.Definition> definitions, List<Long> designationIds) {

		public List<KpiService.Definition> enabledMetrics() {
			return definitions.stream().filter(KpiService.Definition::enabled).toList();
		}

		/** The presence target when this group tracks presence, else null. */
		public Double presenceTarget() {
			return definitions.stream().filter(d -> d.metric() == KpiMetric.STAFF_PRESENCE && d.enabled()).findFirst()
					.map(d -> d.target().doubleValue()).orElse(null);
		}
	}

	/** Every group of the organisation, loaded once, so looking up a person's group costs no further query. */
	public record Directory(List<GroupConfig> groups, GroupConfig fallback, Map<Long, GroupConfig> byDesignation, Map<Long, GroupConfig> byId) {

		/** {@code all} in any order; the default group (or an in-memory one when missing) takes everyone not in a designation's group. */
		public static Directory of(List<GroupConfig> all) {
			GroupConfig fallback = all.stream().filter(GroupConfig::isDefault).findFirst().orElseGet(() -> new GroupConfig(
					GroupRules.inMemoryDefault(), true, KpiService.expand(List.of()), List.of()));
			List<GroupConfig> ordered = new ArrayList<>(all.stream().filter(g -> !g.isDefault())
					.sorted(Comparator.comparing(g -> g.rules().name(), String.CASE_INSENSITIVE_ORDER)).toList());
			ordered.add(fallback);
			Map<Long, GroupConfig> byDesignation = new HashMap<>();
			Map<Long, GroupConfig> byId = new HashMap<>();
			for (GroupConfig group : ordered) {
				if (group.rules().id() != null) {
					byId.put(group.rules().id(), group);
				}
				if (!group.isDefault()) {
					group.designationIds().forEach(id -> byDesignation.put(id, group));
				}
			}
			return new Directory(List.copyOf(ordered), fallback, byDesignation, byId);
		}

		public GroupConfig forDesignation(Long designationId) {
			return designationId == null ? fallback : byDesignation.getOrDefault(designationId, fallback);
		}

		/** An unknown or null id (a group deleted since, an in-memory default) is the default group. */
		public GroupConfig forGroup(Long groupId) {
			return groupId == null ? fallback : byId.getOrDefault(groupId, fallback);
		}

		public GroupConfig forProfile(StaffProfile profile) {
			Designation designation = profile == null ? null : profile.getDesignation();
			return forDesignation(designation == null ? null : designation.getId());
		}
	}

	public record DesignationRef(Long id, String name) {
	}

	/** {@code staffCount} is the active or on-leave staff in the group that the caller may see. */
	public record GroupView(Long id, String name, boolean isDefault, List<DesignationRef> designations, BigDecimal minScore, int minMetrics,
			boolean requireManagerRating, BigDecimal raisePercent, List<KpiService.Definition> metrics, int staffCount) {
	}

	/** The requested state of a group; the server validates every value. */
	public record GroupInput(String name, List<Long> designationIds, BigDecimal minScore, Integer minMetrics, Boolean requireManagerRating,
			BigDecimal raisePercent, List<KpiService.MetricUpdate> metrics) {
	}

	/** What the audit trail keeps of a group. */
	private record GroupSnapshot(String name, boolean isDefault, List<Long> designationIds, BigDecimal minScore, int minMetrics,
			boolean requireManagerRating, BigDecimal raisePercent, List<KpiService.Definition> metrics) {
	}

	private static final int MAX_NAME = 100;

	private final AppraisalGroupRepository groupRepository;
	private final AppraisalGroupDesignationRepository designationLinkRepository;
	private final KpiDefinitionRepository definitionRepository;
	private final DesignationRepository designationRepository;
	private final StaffProfileRepository staffProfileRepository;
	private final CampusScope campusScope;
	private final AuditLogService auditLogService;

	public AppraisalGroupService(AppraisalGroupRepository groupRepository, AppraisalGroupDesignationRepository designationLinkRepository,
			KpiDefinitionRepository definitionRepository, DesignationRepository designationRepository,
			StaffProfileRepository staffProfileRepository, CampusScope campusScope, AuditLogService auditLogService) {
		this.groupRepository = groupRepository;
		this.designationLinkRepository = designationLinkRepository;
		this.definitionRepository = definitionRepository;
		this.designationRepository = designationRepository;
		this.staffProfileRepository = staffProfileRepository;
		this.campusScope = campusScope;
		this.auditLogService = auditLogService;
	}

	/** All groups with their metrics and designations: three queries, however many people are scored with it. */
	@Transactional(readOnly = true)
	public Directory directory() {
		Map<Long, List<KpiDefinition>> definitions = definitionRepository.findAll().stream().collect(Collectors.groupingBy(KpiDefinition::getGroupId));
		Map<Long, List<Long>> designations = designationLinkRepository.findAll().stream().collect(Collectors.groupingBy(
				AppraisalGroupDesignation::getGroupId, Collectors.mapping(AppraisalGroupDesignation::getDesignationId, Collectors.toList())));
		return Directory.of(groupRepository.findAll().stream().map(g -> new GroupConfig(g.rules(), g.isDefault(),
				KpiService.expand(definitions.getOrDefault(g.getId(), List.of())), designations.getOrDefault(g.getId(), List.of()))).toList());
	}

	/** The group one person is scored in: by their staff profile's designation, else the default group. */
	@Transactional(readOnly = true)
	public GroupConfig groupOf(Long personId) {
		return directory().forProfile(staffProfileRepository.findByPersonId(personId).orElse(null));
	}

	/** Creates the default group row when the organisation has none yet, then lists every group, the default last. */
	@Transactional(readOnly = true)
	public List<GroupView> list(Long campusId) {
		ensureDefaultGroup();
		Directory directory = directory();
		Map<Long, String> names = designationNames(directory.groups().stream().flatMap(g -> g.designationIds().stream()).collect(Collectors.toSet()));
		Map<GroupConfig, Integer> counts = new HashMap<>();
		for (StaffProfile profile : staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE))) {
			if (KpiService.visible(campusScope, KpiService.campusId(profile), campusId)) {
				counts.merge(directory.forProfile(profile), 1, Integer::sum);
			}
		}
		return directory.groups().stream().map(g -> view(g, names, counts.getOrDefault(g, 0))).toList();
	}

	@Transactional
	public GroupView create(GroupInput input) {
		// The default group must exist first, or a new group could take its name.
		ensureDefaultGroup();
		List<AppraisalGroup> existing = groupRepository.findAll();
		Validated valid = validate(null, existing, input, List.of());
		AppraisalGroup saved = groupRepository.save(new AppraisalGroup(valid.name(), false, valid.minScore(), valid.minMetrics(),
				valid.requireManagerRating(), valid.raisePercent()));
		valid.metrics().forEach(d -> d.attachTo(saved.getId()));
		designationLinkRepository.saveAll(valid.designationIds().stream().map(id -> new AppraisalGroupDesignation(saved.getId(), id)).toList());
		definitionRepository.saveAll(valid.metrics());
		auditLogService.record("AppraisalGroup", saved.getId(), "CREATE", null, snapshot(saved, valid.designationIds(), valid.metrics()));
		return viewOf(saved, valid.designationIds(), valid.metrics());
	}

	@Transactional
	public GroupView update(Long id, GroupInput input) {
		AppraisalGroup group = group(id);
		List<KpiDefinition> stored = definitionRepository.findByGroupId(id);
		List<AppraisalGroupDesignation> links = designationLinkRepository.findByGroupId(id);
		GroupSnapshot before = snapshot(group, links.stream().map(AppraisalGroupDesignation::getDesignationId).toList(), stored);
		Validated valid = validate(group, groupRepository.findAll(), input, stored);
		group.update(valid.name(), valid.minScore(), valid.minMetrics(), valid.requireManagerRating(), valid.raisePercent());
		groupRepository.save(group);
		// Only the changed links are touched: deleting and re-inserting one in the same flush would trip the unique key.
		Set<Long> wanted = new HashSet<>(valid.designationIds());
		Set<Long> present = links.stream().map(AppraisalGroupDesignation::getDesignationId).collect(Collectors.toSet());
		designationLinkRepository.deleteAll(links.stream().filter(l -> !wanted.contains(l.getDesignationId())).toList());
		designationLinkRepository.saveAll(valid.designationIds().stream().filter(d -> !present.contains(d))
				.map(d -> new AppraisalGroupDesignation(id, d)).toList());
		definitionRepository.saveAll(valid.metrics());
		List<KpiDefinition> after = KpiService.merge(stored, valid.metrics());
		auditLogService.record("AppraisalGroup", id, "UPDATE", before, snapshot(group, valid.designationIds(), after));
		return viewOf(group, valid.designationIds(), after);
	}

	/** Removes the group, its designations and its metric rows; its people fall back to the default group. Closed cycles keep their frozen results. */
	@Transactional
	public void delete(Long id) {
		AppraisalGroup group = group(id);
		if (group.isDefault()) {
			throw new InvalidRequestException("The default group cannot be deleted");
		}
		List<KpiDefinition> stored = definitionRepository.findByGroupId(id);
		List<AppraisalGroupDesignation> links = designationLinkRepository.findByGroupId(id);
		GroupSnapshot before = snapshot(group, links.stream().map(AppraisalGroupDesignation::getDesignationId).toList(), stored);
		definitionRepository.deleteAll(stored);
		designationLinkRepository.deleteAll(links);
		groupRepository.delete(group);
		auditLogService.record("AppraisalGroup", id, "DELETE", before, null);
	}

	/** Looks first: creating it takes a second database connection, which every page load would otherwise need. */
	private void ensureDefaultGroup() {
		if (groupRepository.findDefault().isPresent()) {
			return;
		}
		try {
			groupRepository.createDefaultIfMissing();
		} catch (DataAccessException lostRace) {
			// The other caller's row is there now; the read that follows finds it.
		}
	}

	private AppraisalGroup group(Long id) {
		return groupRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("No appraisal group with id " + id));
	}

	/** The checked values of a save; {@code metrics} holds only the metric rows the request changed. */
	private record Validated(String name, List<Long> designationIds, BigDecimal minScore, int minMetrics, boolean requireManagerRating,
			BigDecimal raisePercent, List<KpiDefinition> metrics) {
	}

	/** Checks everything before anything is saved, so a refused save changes nothing. {@code current} is null for a new group. */
	private Validated validate(AppraisalGroup current, List<AppraisalGroup> all, GroupInput input, List<KpiDefinition> stored) {
		String name = input.name() == null ? "" : input.name().trim();
		if (name.isEmpty()) {
			throw new InvalidRequestException("A group needs a name");
		}
		if (name.length() > MAX_NAME) {
			throw new InvalidRequestException("The group name can have at most " + MAX_NAME + " characters");
		}
		if (all.stream().anyMatch(g -> (current == null || !g.getId().equals(current.getId())) && g.getName().equalsIgnoreCase(name))) {
			throw new InvalidRequestException("A group named " + name + " already exists");
		}
		BigDecimal minScore = input.minScore();
		if (minScore == null || minScore.signum() < 0 || minScore.compareTo(BigDecimal.valueOf(100)) > 0) {
			throw new InvalidRequestException("The minimum score must be between 0 and 100");
		}
		if (minScore.stripTrailingZeros().scale() > 1) {
			throw new InvalidRequestException("The minimum score can have at most 1 decimal place");
		}
		BigDecimal raise = input.raisePercent();
		if (raise != null && (raise.signum() <= 0 || raise.compareTo(BigDecimal.valueOf(100)) > 0)) {
			throw new InvalidRequestException("The raise percentage must be above 0 and at most 100");
		}
		if (raise != null && raise.stripTrailingZeros().scale() > 2) {
			throw new InvalidRequestException("The raise percentage can have at most 2 decimal places");
		}
		boolean requireRating = input.requireManagerRating() == null || input.requireManagerRating();
		Long groupId = current == null ? null : current.getId();
		List<KpiDefinition> prepared = KpiService.prepare(groupId, stored, input.metrics() == null ? List.of() : input.metrics());
		long enabled = KpiService.expand(KpiService.merge(stored, prepared)).stream().filter(KpiService.Definition::enabled).count();
		Integer minMetrics = input.minMetrics();
		if (minMetrics == null || minMetrics < 1) {
			throw new InvalidRequestException("The minimum number of metrics must be at least 1");
		}
		if (enabled > 0 && minMetrics > enabled) {
			throw new InvalidRequestException("The minimum number of metrics (" + minMetrics + ") is more than the " + enabled
					+ " metrics tracked for this group");
		}
		List<Long> designationIds = validateDesignations(current, all, input.designationIds());
		return new Validated(name, designationIds, minScore, minMetrics, requireRating, raise, prepared);
	}

	private List<Long> validateDesignations(AppraisalGroup current, List<AppraisalGroup> all, List<Long> requested) {
		List<Long> ids = requested == null ? List.of() : requested;
		if (current != null && current.isDefault()) {
			if (!ids.isEmpty()) {
				throw new InvalidRequestException("The default group covers everyone else and takes no designations");
			}
			return List.of();
		}
		if (new HashSet<>(ids).size() != ids.size()) {
			throw new InvalidRequestException("A designation is listed twice");
		}
		if (ids.isEmpty()) {
			return List.of();
		}
		Map<Long, Designation> found = designationRepository.findAllById(ids).stream().collect(Collectors.toMap(Designation::getId, d -> d));
		for (Long id : ids) {
			if (id == null || !found.containsKey(id)) {
				throw new IllegalArgumentException("No designation with id " + id);
			}
		}
		Map<Long, String> groupNames = all.stream().collect(Collectors.toMap(AppraisalGroup::getId, AppraisalGroup::getName));
		for (AppraisalGroupDesignation link : designationLinkRepository.findAll()) {
			boolean mine = current != null && link.getGroupId().equals(current.getId());
			if (!mine && ids.contains(link.getDesignationId())) {
				throw new InvalidRequestException(found.get(link.getDesignationId()).getName() + " is already in the group "
						+ groupNames.getOrDefault(link.getGroupId(), "another group"));
			}
		}
		return List.copyOf(ids);
	}

	private Map<Long, String> designationNames(Set<Long> ids) {
		if (ids.isEmpty()) {
			return Map.of();
		}
		return designationRepository.findAllById(ids).stream().collect(Collectors.toMap(Designation::getId, Designation::getName));
	}

	private GroupView view(GroupConfig group, Map<Long, String> names, int staffCount) {
		List<DesignationRef> designations = group.designationIds().stream().map(id -> new DesignationRef(id, names.get(id)))
				.sorted(Comparator.comparing(d -> String.valueOf(d.name()), String.CASE_INSENSITIVE_ORDER)).toList();
		GroupRules r = group.rules();
		return new GroupView(r.id(), r.name(), group.isDefault(), designations, r.minScore(), r.minMetrics(), r.requireManagerRating(),
				r.raisePercent(), group.definitions(), staffCount);
	}

	private GroupView viewOf(AppraisalGroup group, List<Long> designationIds, List<KpiDefinition> metrics) {
		Map<Long, String> names = designationNames(new HashSet<>(designationIds));
		GroupConfig config = new GroupConfig(group.rules(), group.isDefault(), KpiService.expand(metrics), designationIds);
		return view(config, names, countStaff(config, group));
	}

	private int countStaff(GroupConfig config, AppraisalGroup group) {
		Directory directory = directory();
		int count = 0;
		for (StaffProfile profile : staffProfileRepository.findByStatusIn(List.of(StaffProfileStatus.ACTIVE, StaffProfileStatus.ON_LEAVE))) {
			if (KpiService.visible(campusScope, KpiService.campusId(profile), null) && group.getId().equals(directory.forProfile(profile).rules().id())) {
				count++;
			}
		}
		return count;
	}

	private static GroupSnapshot snapshot(AppraisalGroup g, List<Long> designationIds, List<KpiDefinition> metrics) {
		return new GroupSnapshot(g.getName(), g.isDefault(), designationIds, g.getMinScore(), g.getMinMetrics(), g.isRequireManagerRating(),
				g.getRaisePercent(), KpiService.expand(metrics));
	}
}
