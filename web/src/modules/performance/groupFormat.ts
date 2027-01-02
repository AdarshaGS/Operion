import type { AppraisalGroup, GroupRules, KpiMetricConfig } from "../../api/performance";

/** Thresholds print without trailing zeros: 80, 72.5. */
export function plain(value: number): string {
	return String(Number(value.toFixed(2)));
}

export function trackedMetrics(group: { metrics: KpiMetricConfig[] }): KpiMetricConfig[] {
	return group.metrics.filter((m) => m.enabled);
}

/** "Attendance, Punctuality" or a plain "No metrics tracked". */
export function metricsSummary(group: { metrics: KpiMetricConfig[] }): string {
	const tracked = trackedMetrics(group);
	return tracked.length === 0 ? "No metrics tracked" : tracked.map((m) => m.label).join(", ");
}

/** The eligibility rule in a sentence: "Score of 80% or more, scores on at least 3 metrics, manager rating needed". */
export function eligibilitySummary(rules: GroupRules): string {
	const parts = [
		`Score of ${plain(rules.minScore)}% or more`,
		`scores on at least ${rules.minMetrics} ${rules.minMetrics === 1 ? "metric" : "metrics"}`,
		rules.requireManagerRating ? "manager rating needed" : "manager rating not needed",
	];
	return parts.join(", ");
}

export function raiseSummary(rules: GroupRules): string {
	return rules.raisePercent === null ? "No suggested raise" : `${plain(rules.raisePercent)}% suggested raise`;
}

export function designationsSummary(group: AppraisalGroup): string {
	if (group.isDefault) {
		return "Everyone else";
	}
	return group.designations.length === 0 ? "None chosen" : group.designations.map((d) => d.name).join(", ");
}
