import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassDiary, LearningScope } from "../../api/learning";

const mocks = vi.hoisted(() => ({ getDiary: vi.fn(), saveDiaryEntry: vi.fn() }));
vi.mock("../../api/learning", () => mocks);
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ profile: { organisationName: "Test School" } }) }));
vi.mock("./SyllabusTopicPicker", () => ({ SyllabusTopicPicker: () => null }));

import { setSelectedDate, todayIso, useSelectedDate } from "../../layout/selectedDate";
import { DiaryPanel } from "./DiaryPanel";

function WithTopBar() {
	return <DiaryPanel scope={scope} topBarDate={useSelectedDate()} />;
}

const scope: LearningScope = {
	manager: false, reviewer: false, subjects: [], quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: false,
	sections: [{ sectionId: 1, campusId: 1, classId: 7, className: "Grade 5", sectionName: "A", writableSubjectIds: [1] }],
};

const blank = { syllabusTopicId: null, syllabusTopicTitle: null, writtenByName: null, homework: [] };
function diary(overrides: Partial<ClassDiary["entries"][number]>[] = [{}, {}]): ClassDiary {
	return {
		sectionId: 1, classId: 7, className: "Grade 5", sectionName: "A", date: "2027-01-05",
		entries: [
			{ ...blank, subjectId: 1, subjectName: "Maths", canWrite: true, taught: "Fractions", ...overrides[0] },
			{ ...blank, subjectId: 2, subjectName: "Science", canWrite: false, taught: null, ...overrides[1] },
		],
	};
}

describe("DiaryPanel", () => {
	beforeEach(() => {
		mocks.getDiary.mockReset();
		mocks.saveDiaryEntry.mockReset();
	});
	afterEach(() => vi.restoreAllMocks());

	it("lets a teacher edit only their own subject", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		render(<DiaryPanel scope={scope} />);
		expect(await screen.findByText("Science")).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
	});

	it("shows no edit at all when read-only", async () => {
		mocks.getDiary.mockResolvedValue(diary([{ canWrite: false }, {}]));
		render(<DiaryPanel scope={scope} />);
		await screen.findByText("Science");
		expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
	});

	it("saves what was taught for the chosen section and day", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		mocks.saveDiaryEntry.mockResolvedValue(diary([{ taught: "Decimals" }, {}]));
		render(<DiaryPanel scope={scope} />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
		fireEvent.change(screen.getByLabelText("What was taught"), { target: { value: "Decimals" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.saveDiaryEntry).toHaveBeenCalled());
		const today = mocks.getDiary.mock.calls[0][1];
		expect(mocks.saveDiaryEntry).toHaveBeenCalledWith({ sectionId: 1, subjectId: 1, date: today, taught: "Decimals", syllabusTopicId: null });
	});

	it("hides Print and Copy message when nothing is recorded", async () => {
		mocks.getDiary.mockResolvedValue(diary([{ taught: null }, {}]));
		render(<DiaryPanel scope={scope} />);
		await screen.findByText("Science");
		expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Copy message" })).toBeNull();
	});

	it("shows Print and Copy message when something is recorded, and confirms the copy", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
		render(<DiaryPanel scope={scope} />);
		expect(await screen.findByRole("button", { name: "Print" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
		expect(await screen.findByText(/Copied/)).toBeInTheDocument();
		expect(writeText.mock.calls[0][0]).toContain("Taught: Fractions");
	});

	it("shows an error when the clipboard is refused", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("no")) }, configurable: true });
		render(<DiaryPanel scope={scope} />);
		fireEvent.click(await screen.findByRole("button", { name: "Copy message" }));
		expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();
	});

	it("follows the top-bar date and moves it from here, but never past today", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		act(() => setSelectedDate("2026-11-10"));
		render(<WithTopBar />);
		await waitFor(() => expect(mocks.getDiary).toHaveBeenLastCalledWith(1, "2026-11-10"));
		fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
		await waitFor(() => expect(mocks.getDiary).toHaveBeenLastCalledWith(1, "2026-11-09"));
		act(() => setSelectedDate("2099-01-01"));
		await waitFor(() => expect(mocks.getDiary).toHaveBeenLastCalledWith(1, todayIso()));
		act(() => setSelectedDate(todayIso()));
	});

	it("keeps its own date when there is no top bar", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		act(() => setSelectedDate("2026-11-10"));
		render(<DiaryPanel scope={scope} />);
		await waitFor(() => expect(mocks.getDiary).toHaveBeenLastCalledWith(1, todayIso()));
		act(() => setSelectedDate(todayIso()));
	});

	it("ignores the half-typed years a date field reports while typing", async () => {
		mocks.getDiary.mockResolvedValue(diary());
		act(() => setSelectedDate("2026-11-10"));
		render(<WithTopBar />);
		await waitFor(() => expect(mocks.getDiary).toHaveBeenCalledTimes(1));
		fireEvent.change(screen.getByLabelText("Date"), { target: { value: "0002-11-12" } });
		expect(mocks.getDiary).toHaveBeenCalledTimes(1);
		fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-11-12" } });
		await waitFor(() => expect(mocks.getDiary).toHaveBeenLastCalledWith(1, "2026-11-12"));
		act(() => setSelectedDate(todayIso()));
	});
});
