import type { KpiMetricConfig, KpiUnit } from "../../api/performance";

export function isoDate(date: Date): string {
	// Local calendar day: toISOString is UTC and gives yesterday early in the morning in India.
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

export function defaultFrom(): string {
	const date = new Date();
	date.setDate(date.getDate() - 29);
	return isoDate(date);
}

export function formatValue(value: number | null, unit: KpiUnit): string {
	if (value === null) {
		return "—";
	}
	return unit === "PERCENT" ? `${value.toFixed(1)}%` : `${value.toFixed(1)} / 30 days`;
}

export function formatScore(score: number | null): string {
	return score === null ? "—" : `${score.toFixed(1)}%`;
}

/** What the metric is scored against, for a column heading. */
export function targetLabel(metric: KpiMetricConfig): string {
	if (metric.kind === "OUTCOME") {
		return "vs previous period";
	}
	return `target ${targetValue(metric)}`;
}

/** The target alone, for a column headed Target. */
export function targetValue(metric: KpiMetricConfig): string {
	if (metric.kind === "OUTCOME") {
		return "Previous period";
	}
	return metric.unit === "PERCENT" ? `${metric.target}%` : `${metric.target} / 30 days`;
}
