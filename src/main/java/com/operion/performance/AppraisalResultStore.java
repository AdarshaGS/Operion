package com.operion.performance;

import java.util.List;
import java.util.Optional;

import com.operion.identity.Person;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Reads and writes the frozen results of closed cycles, including the JSON form of the scorecard they carry. */
@Component
public class AppraisalResultStore {

	/**
	 * The scorecard part of a result: the metric set of the person's group as it stood at close, their cells under it, the
	 * group's rules and the eligibility decided at close. Results written before groups existed have neither {@code group}
	 * nor {@code eligibility} (they decode as null): such a result has no recorded eligibility.
	 */
	public record Frozen(List<KpiService.Definition> metrics, List<KpiService.Cell> cells, GroupRules group, EligibilityRule.Eligibility eligibility) {
	}

	private final AppraisalResultRepository repository;
	private final ObjectMapper objectMapper;

	public AppraisalResultStore(AppraisalResultRepository repository, ObjectMapper objectMapper) {
		this.repository = repository;
		this.objectMapper = objectMapper;
	}

	public List<AppraisalResult> forCycle(Long cycleId) {
		return repository.findByCycleId(cycleId);
	}

	public Optional<AppraisalResult> forPerson(Long cycleId, Long personId) {
		return repository.findByCycleIdAndPersonId(cycleId, personId);
	}

	public void saveAll(List<AppraisalResult> results) {
		repository.saveAll(results);
	}

	public AppraisalResult newResult(Long cycleId, Long personId, Double overallScore, MetricValue presence, Double managerRating,
			String name, String employeeCode, String designation, String department, Long campusId, Frozen frozen) {
		return new AppraisalResult(cycleId, personId, overallScore, presence == null ? null : presence.value(),
				presence == null ? 0 : presence.sample(), managerRating, name, employeeCode, designation, department, campusId,
				objectMapper.writeValueAsString(frozen));
	}

	public Frozen decode(AppraisalResult result) {
		return objectMapper.readValue(result.getMetricsJson(), Frozen.class);
	}

	/** The stored scorecard as a one-person scorecard over the cycle's dates. */
	public KpiService.Scorecard scorecard(AppraisalResult result, Person person, AppraisalCycle cycle) {
		Frozen frozen = decode(result);
		Long groupId = frozen.group() == null ? null : frozen.group().id();
		String groupName = frozen.group() == null ? null : frozen.group().name();
		return new KpiService.Scorecard(cycle.getStartDate(), cycle.getEndDate(),
				List.of(new KpiService.GroupMetrics(groupId, groupName, frozen.metrics())),
				List.of(new KpiService.TeacherRow(person, groupId, groupName, result.getOverallScore(), frozen.cells())));
	}
}
