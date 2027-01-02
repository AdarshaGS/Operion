import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LearningScope, Syllabus, SyllabusSummaryRow } from "../../api/learning";

const mocks = vi.hoisted(() => ({
	getSyllabus: vi.fn(),
	getSyllabusSummary: vi.fn(),
	addSyllabusTopics: vi.fn(),
	setSyllabusProgress: vi.fn(),
	updateSyllabusTopic: vi.fn(),
	reorderSyllabus: vi.fn(),
	archiveSyllabusTopic: vi.fn(),
}));

vi.mock("../../api/learning", () => mocks);

import { ApiError } from "../../api/client";
import { parseTopicLines } from "./parseTopicLines";
import { SyllabusPanel } from "./SyllabusPanel";

const sec = (sectionId: number, sectionName: string, writable: number[], campusId = 1) => ({ sectionId, campusId, classId: 1, className: "Grade 5", sectionName, writableSubjectIds: writable });
const scope: LearningScope = {
	manager: false, reviewer: false, subjects: [{ id: 1, name: "Maths" }], quizzesEnabled: true, leaderboardsEnabled: true, overviewVisible: false,
	sections: [sec(1, "A", [1]), sec(2, "B", [])],
};

function summary(sectionId: number, campusId: number, className: string, behind = 0): SyllabusSummaryRow {
	return { sectionId, classId: campusId, className, sectionName: "A", campusId, subjectId: 1, subjectName: "Maths", total: 30, completed: 12, behind };
}

function syllabus(canEdit: boolean, progress: Syllabus["topics"][number]["progress"] = []): Syllabus {
	return {
		classId: 1, subjectId: 1, canEdit,
		topics: [
			{ id: 10, chapter: "Fractions", title: "Adding fractions", ordinal: 1, plannedDate: "2026-11-01", progress },
			{ id: 11, chapter: "Fractions", title: "Subtracting fractions", ordinal: 2, plannedDate: null, progress: [] },
		],
	};
}

async function openDetail(data: Syllabus) {
	mocks.getSyllabusSummary.mockResolvedValue([summary(1, 1, "Grade 5")]);
	mocks.getSyllabus.mockResolvedValue(data);
	render(<SyllabusPanel scope={scope} campusId={null} />);
	fireEvent.click(await screen.findByText("Grade 5 – A"));
	await screen.findByText("Adding fractions");
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("parseTopicLines", () => {
	it("makes one topic per non-blank line", () => {
		expect(parseTopicLines(" Fractions ", "Adding\n\n  Subtracting  \n   \n", "2026-11-01")).toEqual([
			{ chapter: "Fractions", title: "Adding", plannedDate: "2026-11-01" },
			{ chapter: "Fractions", title: "Subtracting", plannedDate: "2026-11-01" },
		]);
		expect(parseTopicLines("C", "x", "")[0].plannedDate).toBeNull();
	});
});

describe("SyllabusPanel overview", () => {
	it("shows only the selected campus and the behind count", async () => {
		mocks.getSyllabusSummary.mockResolvedValue([summary(1, 1, "Grade 5", 3), summary(2, 2, "Grade 9")]);
		render(<SyllabusPanel scope={scope} campusId={1} />);
		expect(await screen.findByText("Grade 5 – A")).toBeInTheDocument();
		expect(screen.queryByText("Grade 9 – A")).not.toBeInTheDocument();
		expect(screen.getByText("12 of 30 topics")).toBeInTheDocument();
		expect(screen.getByText("3 behind")).toBeInTheDocument();
	});
});

describe("SyllabusPanel detail", () => {
	it("sends one topic per line when adding topics", async () => {
		await openDetail(syllabus(true));
		mocks.addSyllabusTopics.mockResolvedValue(syllabus(true));
		fireEvent.click(screen.getByRole("button", { name: "Add topics" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText(/Chapter/), { target: { value: "Decimals" } });
		fireEvent.change(within(dialog).getByLabelText(/^Topics/), { target: { value: "Place value\n\nRounding\n" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
		await waitFor(() =>
			expect(mocks.addSyllabusTopics).toHaveBeenCalledWith(1, 1, [
				{ chapter: "Decimals", title: "Place value", plannedDate: null },
				{ chapter: "Decimals", title: "Rounding", plannedDate: null },
			]),
		);
	});

	it("marks a topic done today and clears it", async () => {
		await openDetail(syllabus(false));
		mocks.setSyllabusProgress.mockResolvedValue(syllabus(false, [{ sectionId: 1, completedOn: "2026-11-05", markedByName: "Asha" }]));
		fireEvent.click(screen.getByRole("button", { name: "Mark Adding fractions done in A" }));
		await waitFor(() => expect(mocks.setSyllabusProgress).toHaveBeenCalledWith(10, 1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)));
		mocks.setSyllabusProgress.mockResolvedValue(syllabus(false));
		fireEvent.click(await screen.findByRole("button", { name: "Clear Adding fractions in A" }));
		await waitFor(() => expect(mocks.setSyllabusProgress).toHaveBeenLastCalledWith(10, 1, null));
	});

	it("gives a read-only user no controls", async () => {
		await openDetail(syllabus(false, [{ sectionId: 2, completedOn: "2026-11-05", markedByName: "Ravi" }]));
		expect(screen.getByText("2026-11-05")).toBeInTheDocument();
		// Section B is not writable; section A is, so only A has buttons.
		expect(screen.queryByRole("button", { name: /in B$/ })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add topics" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
	});

	it("shows no progress buttons at all when no section is writable", async () => {
		mocks.getSyllabusSummary.mockResolvedValue([summary(1, 1, "Grade 5")]);
		mocks.getSyllabus.mockResolvedValue(syllabus(false));
		const readOnly = { ...scope, sections: [sec(1, "A", []), sec(2, "B", [])] };
		render(<SyllabusPanel scope={readOnly} campusId={null} />);
		fireEvent.click(await screen.findByText("Grade 5 – A"));
		await screen.findByText("Adding fractions");
		expect(screen.queryByRole("button", { name: /Done today|Earlier date|Clear|Change/ })).not.toBeInTheDocument();
	});

	it("shows a refused add inside the dialog and keeps what was typed", async () => {
		await openDetail(syllabus(true));
		mocks.addSyllabusTopics.mockRejectedValue(new ApiError(400, "That topic is already in the list"));
		fireEvent.click(screen.getByRole("button", { name: "Add topics" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText(/Chapter/), { target: { value: "Decimals" } });
		fireEvent.change(within(dialog).getByLabelText(/^Topics/), { target: { value: "Rounding" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
		expect(await within(dialog).findByText("That topic is already in the list")).toBeInTheDocument();
		expect(within(dialog).getByLabelText(/^Topics/)).toHaveValue("Rounding");
	});
});
