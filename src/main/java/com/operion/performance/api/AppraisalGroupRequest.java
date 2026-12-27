package com.operion.performance.api;

import java.math.BigDecimal;
import java.util.List;

import com.operion.common.EnumParam;
import com.operion.performance.AppraisalGroupService;
import com.operion.performance.KpiMetric;
import com.operion.performance.KpiService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** A group as the page saves it: name, designations, rules and the settings of each listed metric. Values are re-checked by the service. */
public record AppraisalGroupRequest(@NotBlank String name, List<Long> designationIds, @NotNull BigDecimal minScore, @NotNull Integer minMetrics,
		Boolean requireManagerRating, BigDecimal raisePercent, @Valid List<MetricConfig> metrics) {

	public record MetricConfig(@NotBlank String metric, boolean enabled, @NotNull Integer weight, @NotNull BigDecimal target, Integer days) {
	}

	public AppraisalGroupService.GroupInput toInput() {
		List<KpiService.MetricUpdate> updates = metrics == null ? List.of() : metrics.stream().map(m -> new KpiService.MetricUpdate(
				EnumParam.parse(KpiMetric.class, m.metric()), m.enabled(), m.weight(), m.target(), m.days())).toList();
		return new AppraisalGroupService.GroupInput(name, designationIds, minScore, minMetrics, requireManagerRating, raisePercent, updates);
	}
}
