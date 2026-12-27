package com.operion.performance.api;

import java.math.BigDecimal;
import java.util.List;

import com.operion.performance.AppraisalGroupService;

public record AppraisalGroupResponse(Long id, String name, boolean isDefault, List<AppraisalGroupService.DesignationRef> designations,
		BigDecimal minScore, int minMetrics, boolean requireManagerRating, BigDecimal raisePercent, List<KpiDefinitionResponse> metrics,
		int staffCount) {

	public static AppraisalGroupResponse from(AppraisalGroupService.GroupView g) {
		return new AppraisalGroupResponse(g.id(), g.name(), g.isDefault(), g.designations(), g.minScore(), g.minMetrics(),
				g.requireManagerRating(), g.raisePercent(), g.metrics().stream().map(KpiDefinitionResponse::from).toList(), g.staffCount());
	}
}
