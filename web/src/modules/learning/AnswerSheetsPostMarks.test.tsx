import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnswerSheetRosterRow, LearningScope } from "../../api/learning";

const mocks = vi.hoisted(() => ({ schedules: vi.fn(), roster: vi.fn(), post: vi.fn(), codes: new Set<string>() }));

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ hasPermission: (code: string) => mocks.codes.has(code) }) }));
vi.mock("../../api/assets", () => ({ uploadAsset: vi.fn() }));
vi.mock("../../api/learning", () => ({
	listAnswerSheetSchedules: mocks.schedules,
	getAnswerSheetRoster: mocks.roster,
	postAnswerSheetMarks: mocks.post,
	getAnswerSheet: vi.fn(),
	releaseAnswerSheet: vi.fn(),
	saveAnswerSheetMarking: vi.fn(),
	uploadAnswerSheet: vi.fn(),
}));

import { AnswerSheetsPanel } from "./AnswerSheetsPanel";

const scope: LearningScope = { manager: true, reviewer: false, sections: [], subjects: [], quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: true };

function row(id: number, over: Partial<AnswerSheetRosterRow>): AnswerSheetRosterRow {
	return { enrollmentId: id, studentId: id, studentName: `Student ${id}`, rollNumber: id, sectionName: "A", sheetId: id, status: "MARKED", pages: 1, totalMarks: 40, registerEntered: false, registerMarks: null, feeBlocked: false, ...over };
}

function schedule(id: number, examName: string) {
	return { id, campusId: 1, examName, className: "Grade 5", sectionName: "A", subjectId: 1, subjectName: "Maths", examDate: "2026-11-10", maxMarks: 50 };
}

const BUTTON = { name: "Copy totals to marks register" };

async function open(as: LearningScope = scope) {
	render(<AnswerSheetsPanel scope={as} />);
	fireEvent.mouseDown(await screen.findByRole("combobox"));
	fireEvent.click(await within(await screen.findByRole("listbox")).findByText(/Term 1/));
	await screen.findByText("Student 1");
}

beforeEach(() => {
	mocks.codes = new Set(["MARKS_ENTER"]);
	mocks.schedules.mockResolvedValue([schedule(7, "Term 1")]);
	mocks.roster.mockReset();
	mocks.roster.mockResolvedValue([row(1, {}), row(2, { registerEntered: true, registerMarks: 35 }), row(3, { feeBlocked: true }), row(4, { status: "UPLOADED", totalMarks: null })]);
});
afterEach(() => vi.clearAllMocks());

describe("copying answer sheet totals to the marks register", () => {
	it("asks first, then copies and says who was left out", async () => {
		mocks.post.mockResolvedValue({ posted: 1, alreadyEntered: 1, feeBlocked: 1, notMarked: 1 });
		await open();
		expect(screen.getByText("35 (sheet says 40)")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", BUTTON));
		expect(mocks.post).not.toHaveBeenCalled();
		expect(await screen.findByText(/enters marks for 1 student\./)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Copy" }));
		await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(7));
		expect(await screen.findByText(/Copied marks for 1 student\. Left out: 1 already in the register, 1 without a marked sheet, 1 with an unpaid admission fee\./)).toBeInTheDocument();
		expect(mocks.roster).toHaveBeenCalledTimes(2);
	});

	it("has no copy button without permission to enter marks", async () => {
		mocks.codes = new Set();
		await open();
		expect(screen.queryByRole("button", BUTTON)).toBeNull();
	});

	it("has no copy button when nothing is ready", async () => {
		mocks.roster.mockResolvedValue([row(1, { registerEntered: true, registerMarks: 40 })]);
		await open();
		expect(screen.queryByRole("button", BUTTON)).toBeNull();
	});

	it("counts only the sections a teacher may mark", async () => {
		mocks.roster.mockResolvedValue([row(1, {}), row(2, { sectionName: "B" }), row(3, { sectionName: "B" })]);
		const section = (sectionId: number, sectionName: string, writableSubjectIds: number[]) => ({ sectionId, campusId: 1, classId: 1, className: "Grade 5", sectionName, writableSubjectIds });
		await open({ ...scope, manager: false, sections: [section(1, "A", [1]), section(2, "B", [])] });
		fireEvent.click(screen.getByRole("button", BUTTON));
		expect(await screen.findByText(/enters marks for 1 student\./)).toBeInTheDocument();
	});

	it("ignores a student list that arrives after another exam was chosen", async () => {
		mocks.schedules.mockResolvedValue([schedule(7, "Term 1"), schedule(8, "Term 2")]);
		let finishFirst: (rows: AnswerSheetRosterRow[]) => void = () => {};
		mocks.roster.mockImplementation((id: number) => (id === 7 ? new Promise((resolve) => { finishFirst = resolve; }) : Promise.resolve([row(2, {})])));
		render(<AnswerSheetsPanel scope={scope} />);
		for (const exam of [/Term 1/, /Term 2/]) {
			fireEvent.mouseDown(await screen.findByRole("combobox"));
			fireEvent.click(await within(await screen.findByRole("listbox")).findByText(exam));
			await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
		}
		await screen.findByText("Student 2");
		await act(async () => finishFirst([row(1, {})]));
		expect(screen.queryByText("Student 1")).not.toBeInTheDocument();
		expect(screen.getByText("Student 2")).toBeInTheDocument();
	});
});
