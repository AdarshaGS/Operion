import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LearningScope, LessonPlanResponse } from "../../api/learning";

const mocks = vi.hoisted(() => ({
	listLessonPlans: vi.fn(),
	getLessonPlanCalendar: vi.fn(async () => []),
	copyLessonPlan: vi.fn(),
	createLessonPlan: vi.fn(),
	getSyllabus: vi.fn(),
}));

vi.mock("../../api/learning", () => ({
	listLessonPlans: mocks.listLessonPlans,
	getLessonPlanCalendar: mocks.getLessonPlanCalendar,
	copyLessonPlan: mocks.copyLessonPlan,
	createLessonPlan: mocks.createLessonPlan,
	getSyllabus: mocks.getSyllabus,
	editLessonPlan: vi.fn(),
	submitLessonPlan: vi.fn(),
	approveLessonPlan: vi.fn(),
	rejectLessonPlan: vi.fn(),
}));

import { LessonPlansPanel } from "./LessonPlansPanel";

const sec = (sectionId: number, classId: number, className: string, sectionName: string, writable: number[]) => ({ sectionId, campusId: 1, classId, className, sectionName, writableSubjectIds: writable });
const scope: LearningScope = {
	manager: false, reviewer: false, subjects: [{ id: 1, name: "Maths" }, { id: 2, name: "Science" }], quizzesEnabled: true, leaderboardsEnabled: true, overviewVisible: false,
	sections: [sec(1, 5, "Grade 5", "A", [1]), sec(2, 5, "Grade 5", "B", [1]), sec(3, 6, "Grade 6", "A", [1]), sec(4, 6, "Grade 6", "B", [2])],
};

const plan: LessonPlanResponse = {
	id: 7, campusId: 1, sectionId: 1, className: "Grade 5", sectionName: "A", subjectId: 1, subjectName: "Maths", planDate: "2026-11-10", title: "Fractions",
	objectives: null, activities: null, resources: null, status: "DRAFT", authorName: "Asha", submittedAt: null, reviewNote: null, reviewedByName: null, reviewedAt: null,
	syllabusTopicId: 10, syllabusTopicTitle: "Adding fractions",
};

function choose(dialog: HTMLElement, label: RegExp, option: string) {
	fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: label }));
	fireEvent.click(within(document.body).getByRole("option", { name: option }));
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.listLessonPlans.mockResolvedValue([plan]);
	mocks.getSyllabus.mockImplementation(async (classId: number) => ({
		classId, subjectId: 1, canEdit: false,
		topics: [{ id: classId * 100, chapter: "Ch", title: `Topic of class ${classId}`, ordinal: 1, plannedDate: null, progress: [] }],
	}));
});

describe("lesson plan syllabus links", () => {
	it("shows the topic under the plan title", async () => {
		render(<LessonPlansPanel scope={scope} />);
		expect(await screen.findByText("Topic: Adding fractions")).toBeInTheDocument();
	});

	it("copies a plan to another section with a new date, offering only sections where the subject is writable", async () => {
		mocks.copyLessonPlan.mockResolvedValue(plan);
		render(<LessonPlansPanel scope={scope} />);
		fireEvent.click(await screen.findByRole("button", { name: "Copy to another section" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /Section/ }));
		const options = screen.getAllByRole("option").map((o) => o.textContent);
		expect(options).toEqual(["Grade 5 – B", "Grade 6 – A"]);
		fireEvent.click(screen.getByRole("option", { name: "Grade 6 – A" }));
		fireEvent.change(within(dialog).getByLabelText(/Date/), { target: { value: "2026-11-12" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Copy" }));
		await waitFor(() => expect(mocks.copyLessonPlan).toHaveBeenCalledWith(7, { sectionId: 3, planDate: "2026-11-12" }));
	});

	it("clears the chosen topic when the section changes", async () => {
		mocks.createLessonPlan.mockResolvedValue(plan);
		render(<LessonPlansPanel scope={scope} />);
		fireEvent.click(await screen.findByRole("button", { name: "New plan" }));
		const dialog = await screen.findByRole("dialog");
		choose(dialog, /Subject/, "Maths");
		await within(dialog).findByRole("combobox", { name: /Syllabus topic/ });
		choose(dialog, /Syllabus topic/, "Ch – Topic of class 5");
		fireEvent.change(within(dialog).getByLabelText(/Date/), { target: { value: "2026-11-12" } });
		fireEvent.change(within(dialog).getByLabelText(/Title/), { target: { value: "Plan" } });
		choose(dialog, /Section/, "Grade 6 – A");
		// The subject was reset with the section; pick it again and the topic must be empty.
		choose(dialog, /Subject/, "Maths");
		await within(dialog).findByRole("combobox", { name: /Syllabus topic/ });
		expect((within(dialog).getByRole("combobox", { name: /Syllabus topic/ }).textContent ?? "").replace(/\u200b/g, "").trim()).toBe("");
		fireEvent.click(within(dialog).getByRole("button", { name: "Save draft" }));
		await waitFor(() => expect(mocks.createLessonPlan).toHaveBeenCalled());
		expect(mocks.createLessonPlan.mock.calls[0][0]).toMatchObject({ sectionId: 3, subjectId: 1, syllabusTopicId: null });
	});
});
