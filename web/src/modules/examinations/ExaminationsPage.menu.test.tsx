import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, test, vi } from "vitest";
import { getExamOverview, type ExamOverviewResponse } from "../../api/examOverview";
import { setSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { ExaminationsPage } from "./ExaminationsPage";

const granted = vi.hoisted(() => ({ codes: [] as string[] }));

vi.mock("../../auth/useCan", () => ({ useCan: (...codes: string[]) => codes.some((c) => granted.codes.includes(c)) }));
vi.mock("../../api/examOverview", () => ({ getExamOverview: vi.fn() }));
vi.mock("./ExamsOverviewPanel", () => ({ ExamsOverviewPanel: ({ actions }: { actions: ReactNode }) => <div>{actions}</div> }));
vi.mock("./CreateExamDialog", () => ({ CreateExamDialog: ({ open }: { open: boolean }) => (open ? <div>create dialog</div> : null) }));

vi.mock("./GradingScalesPanel", () => ({ GradingScalesPanel: () => <div>grading panel</div> }));
vi.mock("./ExaminationSettingsPanel", () => ({ ExaminationSettingsPanel: () => <div>settings panel</div> }));

function renderPage() {
	render(
		<MemoryRouter initialEntries={["/examinations"]}>
			<Routes>
				<Route path="/examinations" element={<ExaminationsPage />} />
				<Route path="/examinations/year-results" element={<div>year results page</div>} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	vi.mocked(getExamOverview).mockReset().mockReturnValue(new Promise(() => {}));
	act(() => setSelectedAcademicYearId(1));
	granted.codes = ["EXAM_MANAGE", "REPORT_CARD_PUBLISH"];
});

test("the menu opens the create dialog", async () => {
	renderPage();
	await screen.findByRole("button", { name: "Examination actions" });
	await vi.waitFor(() => {
		fireEvent.click(screen.getByLabelText("Examination actions"));
		expect(screen.getByRole("menuitem", { name: "Create examination" }).getAttribute("aria-disabled")).not.toBe("true");
	});
	fireEvent.click(screen.getByRole("menuitem", { name: "Create examination" }));
	expect(screen.getByText("create dialog")).toBeTruthy();
});

test("the menu opens year results", () => {
	renderPage();
	fireEvent.click(screen.getByRole("button", { name: "Examination actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name: "Year results" }));
	expect(screen.getByText("year results page")).toBeTruthy();
});

test("only permitted actions are listed", () => {
	granted.codes = ["REPORT_CARD_PUBLISH"];
	renderPage();
	fireEvent.click(screen.getByRole("button", { name: "Examination actions" }));
	expect(screen.queryByRole("menuitem", { name: "Create examination" })).toBeNull();
	expect(screen.getByRole("menuitem", { name: "Year results" })).toBeTruthy();
});

test("without create or publish rights the menu still offers grading scales and settings", () => {
	granted.codes = [];
	renderPage();
	fireEvent.click(screen.getByRole("button", { name: "Examination actions" }));
	expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Grading scales", "Settings"]);
});

test.each([
	["Grading scales", "grading panel"],
	["Settings", "settings panel"],
])("%s opens from the menu and Back returns to the overview", (item, panel) => {
	renderPage();
	expect(screen.queryByRole("tab")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Examination actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name: item }));
	expect(screen.getByText(panel)).toBeTruthy();
	expect(screen.queryByText("Total examinations")).toBeNull();
	fireEvent.click(screen.getByText("Back to examinations"));
	expect(screen.queryByText(panel)).toBeNull();
	expect(screen.getByText("Total examinations")).toBeTruthy();
});

test("follows the top-bar academic year and ignores a late answer for the previous one", async () => {
	const answers: Record<number, (value: ExamOverviewResponse) => void> = {};
	vi.mocked(getExamOverview).mockImplementation((yearId) => new Promise((resolve) => (answers[yearId] = resolve)));
	const overview = (totalExams: number) => ({ totalExams, upcomingExams: 0, marksPendingSubjects: 0, marksPendingClasses: 0, resultsPublishedExams: 0, exams: [] }) as unknown as ExamOverviewResponse;
	renderPage();
	expect(getExamOverview).toHaveBeenLastCalledWith(1);
	act(() => setSelectedAcademicYearId(2));
	expect(getExamOverview).toHaveBeenLastCalledWith(2);
	await act(async () => answers[2](overview(42)));
	await act(async () => answers[1](overview(77)));
	expect(screen.getByText("42")).toBeTruthy();
	expect(screen.queryByText("77")).toBeNull();
});
