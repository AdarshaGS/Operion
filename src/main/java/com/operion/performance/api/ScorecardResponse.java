package com.operion.performance.api;

import java.time.LocalDate;
import java.util.List;

import com.operion.performance.KpiService;

public record ScorecardResponse(LocalDate from, LocalDate to, List<GroupMetrics> groups, List<TeacherRow> teachers) {

	public record GroupMetrics(Long groupId, String groupName, List<KpiDefinitionResponse> metrics) {
	}

	public record Cell(String metric, Double value, int sample, Double score, Double previous) {
	}

	public record TeacherRow(Long personId, String name, Long groupId, String groupName, Double overallScore, List<Cell> cells) {
	}

	public static ScorecardResponse from(KpiService.Scorecard scorecard) {
		return new ScorecardResponse(scorecard.from(), scorecard.to(),
				scorecard.groups().stream().map(g -> new GroupMetrics(g.groupId(), g.groupName(),
						g.metrics().stream().map(KpiDefinitionResponse::from).toList())).toList(),
				scorecard.teachers().stream().map(row -> new TeacherRow(row.person().getId(),
						(row.person().getFirstName() + " " + row.person().getLastName()).trim(), row.groupId(), row.groupName(), row.overallScore(),
						row.cells().stream().map(c -> new Cell(c.metric().name(), c.value(), c.sample(), c.score(), c.previous())).toList()))
						.toList());
	}
}
