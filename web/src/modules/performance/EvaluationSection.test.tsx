import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Appraisal } from "../../api/performance";
import { EvaluationSection } from "./EvaluationSection";

const NOTE = "No ratings have been recorded for this cycle yet.";

function show(feedback: unknown[]) {
	const appraisal = {
		cycle: { id: 3, name: "Term 1", startDate: "2026-01-01", endDate: "2026-03-31", status: "OPEN" },
		scorecard: { from: "2026-01-01", to: "2026-03-31", groups: [], teachers: [] },
		feedback, goals: [], staff: null,
	} as unknown as Appraisal;
	render(<MemoryRouter><EvaluationSection appraisal={appraisal} canRate={false} onRate={vi.fn()} formId="rate" editing={false} onEditingChange={vi.fn()} /></MemoryRouter>);
}

describe("EvaluationSection reviewer ratings", () => {
	it("says there are no ratings only in the info button's tooltip", async () => {
		show([]);
		expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
		fireEvent.mouseOver(screen.getByRole("button", { name: NOTE }));
		expect(await screen.findByRole("tooltip")).toHaveTextContent(NOTE);
	});

	it("shows the ratings and no info button once there is one", () => {
		show([{ id: 1, source: "MANAGER", reviewerName: "Kiran", rating: 4, comment: "Good", mine: false, updatedAt: "2026-02-01T10:00:00Z" }]);
		expect(screen.getByText("Good")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: NOTE })).not.toBeInTheDocument();
	});
});

describe("EvaluationSection criteria", () => {
	it("shows each metric's target in its own column", () => {
		const base = { description: "", weight: 1, enabled: true, usesDays: false, days: null, maxTarget: 100 };
		const appraisal = {
			cycle: { id: 3, name: "Term 1", startDate: "2026-01-01", endDate: "2026-03-31", status: "OPEN" },
			scorecard: {
				groups: [{ metrics: [
					{ ...base, metric: "A", label: "Punctuality", unit: "PERCENT", kind: "STANDARD", target: 90 },
					{ ...base, metric: "B", label: "Homework issued", unit: "PER_30_DAYS", kind: "STANDARD", target: 10 },
					{ ...base, metric: "C", label: "Average marks", unit: "PERCENT", kind: "OUTCOME", target: 100 },
				] }],
				teachers: [{ personId: 9, overallScore: null, cells: [...Array(2).fill({ value: null, sample: 0, score: null, previous: null }), { value: 72, sample: 3, score: 95, previous: 70 }] }],
			},
			feedback: [], goals: [], staff: null,
		} as unknown as Appraisal;
		render(<MemoryRouter><EvaluationSection appraisal={appraisal} canRate={false} onRate={vi.fn()} formId="rate" editing={false} onEditingChange={vi.fn()} /></MemoryRouter>);
		const rows = within(screen.getByRole("table", { name: "Evaluation criteria" })).getAllByRole("row");
		const column = within(rows[0]).getAllByRole("columnheader").findIndex((h) => h.textContent === "Target");
		expect(rows.slice(1).map((r) => within(r).getAllByRole("cell")[column].textContent)).toEqual(["90%", "10 / 30 days", "Previous period"]);
		// Without a value, Result and Score hold only a dash.
		expect(within(rows[1]).getAllByRole("cell").slice(column + 1).map((c) => c.textContent)).toEqual(["—", "—"]);
		expect(within(rows[3]).getAllByRole("cell").slice(column + 1).map((c) => c.textContent)).toEqual(["72.0%", "95.0%"]);
		expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
		expect(screen.queryByText(/records|Not scored/)).not.toBeInTheDocument();
	});
});
