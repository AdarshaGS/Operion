import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import type { SectionYearResultsResponse } from "../../api/yearResults";

const row = (id: number, name: string, computed: "PROMOTED" | "NEEDS_REVIEW", override: "PROMOTED" | null = null) => ({
	id,
	enrollmentId: id,
	studentId: id,
	studentName: name,
	admissionNumber: `ADM-${id}`,
	computedOutcome: computed,
	overrideOutcome: override,
	overrideReason: override ? "Teacher call" : null,
	overrideAt: null,
	effectiveOutcome: override ?? computed,
	computedAt: "2026-04-30T00:00:00Z",
});

let payload: SectionYearResultsResponse;

vi.mock("../../layout/selectedAcademicYear", () => ({ useSelectedAcademicYearId: () => 7 }));
vi.mock("../../api/gradeLevels", () => ({ listGradeLevels: vi.fn(async () => [{ id: 1, name: "Grade 5", sequenceOrder: 5, stage: null }]) }));
vi.mock("../../api/schoolClasses", () => ({
	listSchoolClasses: vi.fn(async () => [{ id: 11, academicYearId: 7, campusId: 1, campusName: "", gradeLevelId: 1, displayName: null, status: "ACTIVE" }]),
}));
vi.mock("../../api/sections", () => ({ listSections: vi.fn(async () => [{ id: 21, schoolClassId: 11, name: "A", capacity: 40, room: null, status: "ACTIVE" }, { id: 22, schoolClassId: 11, name: "B", capacity: 40, room: null, status: "ACTIVE" }]) }));
vi.mock("../../api/yearResults", () => ({
	getYearResults: vi.fn(async () => payload),
	computeYearResults: vi.fn(),
	overrideYearResult: vi.fn(),
	finaliseYearResults: vi.fn(),
	unfinaliseYearResults: vi.fn(),
}));

import * as yearResultsApi from "../../api/yearResults";
import { YearResultsPage } from "./YearResultsPage";

function grant(...codes: string[]) {
	const held = new Set(codes);
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => held.has(code),
		hasAnyPermission: (wanted: string[]) => wanted.some((code) => held.has(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

async function openSection() {
	render(
		<MemoryRouter>
			<YearResultsPage />
		</MemoryRouter>,
	);
	for (const [label, option] of [["Class", "Grade 5"], ["Section", "A"]] as const) {
		await waitFor(() => expect(screen.getByLabelText(label)).not.toHaveAttribute("aria-disabled", "true"));
		fireEvent.mouseDown(screen.getByLabelText(label));
		fireEvent.click(await screen.findByRole("option", { name: option }));
	}
}

afterEach(() => vi.restoreAllMocks());

describe("YearResultsPage", () => {
	it("renders the rows and disables Finalise while a student still needs review", async () => {
		grant("REPORT_CARD_PUBLISH");
		payload = { sectionId: 21, academicYearId: 7, lockStatus: "NOT_FINALISED", finalisedAt: null, reopenedAt: null, reopenReason: null, results: [row(1, "Meera", "PROMOTED"), row(2, "Rohan", "NEEDS_REVIEW")] };
		await openSection();
		expect(await screen.findByText("Meera")).toBeInTheDocument();
		expect(screen.getByText("Rohan")).toBeInTheDocument();
		expect(screen.getByText(/draft/i)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Finalise results" })).toBeDisabled();
	});

	it("enables Finalise once every row is resolved", async () => {
		grant("REPORT_CARD_PUBLISH");
		payload = { sectionId: 21, academicYearId: 7, lockStatus: "NOT_FINALISED", finalisedAt: null, reopenedAt: null, reopenReason: null, results: [row(2, "Rohan", "NEEDS_REVIEW", "PROMOTED")] };
		await openSection();
		await screen.findByText("Rohan");
		expect(screen.getByRole("button", { name: "Finalise results" })).toBeEnabled();
	});

	it("requires a reason in the override dialog", async () => {
		grant("REPORT_CARD_PUBLISH");
		payload = { sectionId: 21, academicYearId: 7, lockStatus: "NOT_FINALISED", finalisedAt: null, reopenedAt: null, reopenReason: null, results: [row(2, "Rohan", "NEEDS_REVIEW")] };
		await openSection();
		await screen.findByText("Rohan");
		fireEvent.click(screen.getByRole("button", { name: "Override" }));
		const dialog = await screen.findByRole("dialog");
		const save = within(dialog).getByRole("button", { name: "Save override" });
		expect(save).toBeDisabled();
		fireEvent.change(within(dialog).getByLabelText(/reason/i), { target: { value: "Passed supplementary" } });
		expect(save).toBeEnabled();
	});

	it("shows Unfinalise only with YEAR_RESULT_UNFINALISE", async () => {
		grant("REPORT_CARD_PUBLISH");
		payload = { sectionId: 21, academicYearId: 7, lockStatus: "FINALISED", finalisedAt: "2026-04-30T10:00:00Z", reopenedAt: null, reopenReason: null, results: [row(1, "Meera", "PROMOTED")] };
		await openSection();
		await screen.findByText("Meera");
		expect(screen.queryByRole("button", { name: "Unfinalise" })).not.toBeInTheDocument();
	});

	it("clears stale rows and the error when the section changes, and disables actions until loaded", async () => {
		grant("REPORT_CARD_PUBLISH");
		payload = { sectionId: 21, academicYearId: 7, lockStatus: "NOT_FINALISED", finalisedAt: null, reopenedAt: null, reopenReason: null, results: [row(1, "Meera", "PROMOTED")] };
		await openSection();
		await screen.findByText("Meera");
		expect(screen.getByRole("button", { name: "Compute results" })).toBeEnabled();

		// Switch to section B whose request never resolves: A's rows must vanish and actions stay disabled.
		vi.mocked(yearResultsApi.getYearResults).mockImplementationOnce(() => new Promise(() => {}));
		fireEvent.mouseDown(screen.getByLabelText("Section"));
		fireEvent.click(await screen.findByRole("option", { name: "B" }));
		await waitFor(() => expect(screen.queryByText("Meera")).not.toBeInTheDocument());
		expect(screen.getByRole("button", { name: "Compute results" })).toBeDisabled();
	});
});
