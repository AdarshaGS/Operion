import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { CycleOverview, StaffRow } from "../../api/performance";
import { EligiblePanel } from "./EligiblePanel";

const row = (over: Partial<StaffRow>): StaffRow => ({
	personId: 1, name: "Asha", employeeCode: "E1", designation: "Teacher", department: null, presencePercent: null, overallScore: 90,
	reviewStatus: "REVIEWED", managerRating: 4, selfAppraisalSubmitted: false, goalCount: 0, goalsAchieved: 0, lastUpdated: null,
	groupId: 1, groupName: "Teachers", scoredMetrics: 3, eligible: true, reasons: [], topPerformer: false, ...over,
});

function overview(status: "OPEN" | "CLOSED", staff: StaffRow[]): CycleOverview {
	return { cycle: { id: 3, name: "Term 1", startDate: "2026-01-01", endDate: "2026-03-31", status }, staff } as unknown as CycleOverview;
}

function show(o: CycleOverview) {
	render(<MemoryRouter><EligiblePanel overview={o} loading={false} error={null} onRetry={vi.fn()} /></MemoryRouter>);
}
const names = (table: HTMLElement) => within(table).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);

describe("EligiblePanel", () => {
	it("lists eligible people highest score first and marks Top performer only where the server says so", () => {
		show(overview("CLOSED", [
			row({ personId: 1, name: "Asha", overallScore: 85 }),
			row({ personId: 2, name: "Bala", overallScore: 100, topPerformer: true }),
			row({ personId: 3, name: "Devi", overallScore: 100 }),
			row({ personId: 4, name: "Chitra", overallScore: 99.9, topPerformer: false }),
		]));
		const table = screen.getByRole("table", { name: "Eligible staff" });
		expect(names(table)).toEqual(["BalaE1Top performer", "DeviE1", "ChitraE1", "AshaE1"]);
		expect(screen.getAllByText("Top performer")).toHaveLength(1);
		expect(within(within(table).getAllByRole("row")[1]).getByText("Top performer")).toBeInTheDocument();
	});

	it("shows reasons for people who are not eligible, below the eligible ones", () => {
		show(overview("CLOSED", [
			row({ personId: 1, name: "Asha", overallScore: 72, eligible: false, reasons: ["Score 72.0%, needs 80%", "No manager rating"] }),
			row({ personId: 2, name: "Bala" }),
		]));
		expect(screen.getByRole("heading", { name: "Not eligible (1)" })).toBeInTheDocument();
		const table = screen.getByRole("table", { name: "Staff not eligible" });
		expect(within(table).getByText("Score 72.0%, needs 80%")).toBeInTheDocument();
		expect(within(table).getByText("No manager rating")).toBeInTheDocument();
		expect(within(screen.getByRole("table", { name: "Eligible staff" })).queryByText("Asha")).not.toBeInTheDocument();
	});

	it("calls the second list 'yet' while the cycle is open, with no raise controls", () => {
		show(overview("OPEN", [row({ personId: 1, eligible: false, reasons: ["No score yet"], overallScore: null })]));
		expect(screen.getByRole("heading", { name: "Not eligible yet (1)" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /raise/i })).not.toBeInTheDocument();
	});

	it("says eligibility was not recorded when the server sends null, and lists nobody as eligible", () => {
		show(overview("CLOSED", [row({ eligible: null, reasons: [] })]));
		expect(screen.getByText(/Eligibility was not recorded for this cycle/)).toBeInTheDocument();
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
	});

	it("lists people without recorded eligibility separately, and names are links a keyboard can reach", () => {
		show(overview("CLOSED", [row({ personId: 1, name: "Asha" }), row({ personId: 2, name: "Bala", eligible: null })]));
		expect(names(screen.getByRole("table", { name: "Staff with no recorded eligibility" }))).toEqual(["BalaE1"]);
		expect(screen.getByText(/not recorded for some people/)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Asha" })).toHaveAttribute("href", "/performance/staff/1?cycle=3");
	});
});
