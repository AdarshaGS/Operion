import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { KpiMetricConfig, Scorecard, ScorecardTeacher } from "../../api/performance";
import { ScorecardTable } from "./ScorecardTable";

const metric = (key: string): KpiMetricConfig => ({
	metric: key, label: `Metric ${key}`, description: "", unit: "PERCENT", kind: "STANDARD", usesDays: false, maxTarget: 100, enabled: true, weight: 10, target: 80, days: null,
});
const cell = (key: string, value: number | null) => ({ metric: key, value, sample: value === null ? 0 : 4, score: value, previous: null });
const person = (personId: number, name: string, groupId: number, groupName: string, overallScore: number | null, cells: ScorecardTeacher["cells"]): ScorecardTeacher =>
	({ personId, name, groupId, groupName, overallScore, cells });

const scorecard: Scorecard = {
	from: "2026-11-28", to: "2026-12-27",
	groups: [
		{ groupId: 1, groupName: "Teachers", metrics: [metric("A"), metric("B")] },
		{ groupId: 2, groupName: "Admin", metrics: [metric("C")] },
	],
	teachers: [
		person(1, "Bala", 1, "Teachers", 100, [cell("A", 90), cell("B", null)]),
		person(2, "Asha", 1, "Teachers", 99.9, [cell("A", 80), cell("B", 70)]),
		person(3, "Chitra", 2, "Admin", null, [cell("C", null)]),
	],
};

describe("ScorecardTable", () => {
	it("shows one table per group, each with its own metric columns", () => {
		render(<ScorecardTable scorecard={scorecard} />);
		const teachers = screen.getByRole("table", { name: "Teachers scores" });
		const admin = screen.getByRole("table", { name: "Admin scores" });
		expect(screen.getAllByRole("table")).toHaveLength(2);
		expect(within(teachers).getByText(/Metric A/)).toBeInTheDocument();
		expect(within(teachers).queryByText(/Metric C/)).not.toBeInTheDocument();
		expect(within(admin).getByText(/Metric C/)).toBeInTheDocument();
		expect(within(admin).getByText("Chitra")).toBeInTheDocument();
		expect(within(admin).queryByText("Bala")).not.toBeInTheDocument();
	});

	it("keeps the order the server gave and never marks a top performer", () => {
		render(<ScorecardTable scorecard={scorecard} />);
		const rows = within(screen.getByRole("table", { name: "Teachers scores" })).getAllByRole("row").slice(1);
		expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["Bala", "Asha"]);
		expect(screen.queryByText("Top performer")).not.toBeInTheDocument();
	});

	it("says so when there is nobody to show", () => {
		render(<ScorecardTable scorecard={{ ...scorecard, groups: [], teachers: [] }} />);
		expect(screen.getByText("No staff to show for this period.")).toBeInTheDocument();
	});
});
