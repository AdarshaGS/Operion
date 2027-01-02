import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeworkResponse, LearningScope } from "../../api/learning";

const mocks = vi.hoisted(() => ({
	listHomework: vi.fn(),
	assignHomeworkToSections: vi.fn(),
}));

vi.mock("../../api/learning", () => ({
	listHomework: mocks.listHomework,
	assignHomeworkToSections: mocks.assignHomeworkToSections,
	cancelHomework: vi.fn(),
	updateHomework: vi.fn(),
}));
vi.mock("./AttachmentField", () => ({ AttachmentField: () => null }));

import { HomeworkPanel } from "./HomeworkPanel";

function hw(id: number, campusId: number, title: string, sectionId = 1): HomeworkResponse {
	return {
		id, campusId, sectionId, className: "Grade 5", sectionName: "A", subjectId: 1, subjectName: "Maths", title, description: null, dueDate: "2026-11-20",
		attachmentRef: null, attachmentUrl: null, status: "ACTIVE", assignedByName: "Asha", enrolled: 25, submitted: 0, reviewed: 0, done: 15, lateDone: 3, notDone: 2,
	};
}

const sec = (sectionId: number, sectionName: string, writable: number[]) => ({ sectionId, campusId: 1, classId: 1, className: "Grade 5", sectionName, writableSubjectIds: writable });
const scope: LearningScope = {
	manager: false, reviewer: false, subjects: [{ id: 1, name: "Maths" }, { id: 2, name: "Science" }], quizzesEnabled: true, leaderboardsEnabled: true, overviewVisible: false,
	sections: [sec(1, "A", [1]), sec(2, "B", [1]), sec(3, "C", [2])],
};

beforeEach(() => {
	mocks.listHomework.mockResolvedValue([hw(1, 1, "Fractions"), hw(2, 2, "Poems")]);
});
afterEach(() => vi.clearAllMocks());

describe("HomeworkPanel", () => {
	it("shows only the selected campus's homework and a readable done summary", async () => {
		render(<HomeworkPanel scope={scope} campusId={2} />, { wrapper: MemoryRouter });
		expect(await screen.findByText("Poems")).toBeInTheDocument();
		expect(screen.queryByText("Fractions")).toBeNull();
		expect(screen.getByText("18 of 25 done, 2 not done")).toBeInTheDocument();
	});

	it("shows every campus when none is selected", async () => {
		render(<HomeworkPanel scope={scope} />, { wrapper: MemoryRouter });
		expect(await screen.findByText("Fractions")).toBeInTheDocument();
		expect(screen.getByText("Poems")).toBeInTheDocument();
	});

	it("assigns to several sections, offering only sections writable for the subject", async () => {
		mocks.assignHomeworkToSections.mockResolvedValue([]);
		render(<HomeworkPanel scope={scope} />, { wrapper: MemoryRouter });
		fireEvent.click(await screen.findByRole("button", { name: "Assign" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.mouseDown(within(dialog).getByLabelText(/Subject/));
		fireEvent.click(await screen.findByRole("option", { name: "Maths" }));
		fireEvent.mouseDown(within(dialog).getByLabelText(/Sections/));
		expect(screen.queryByRole("option", { name: "Grade 5 – C" })).toBeNull();
		fireEvent.click(screen.getByRole("option", { name: "Grade 5 – A" }));
		fireEvent.click(screen.getByRole("option", { name: "Grade 5 – B" }));
		fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
		fireEvent.change(within(dialog).getByLabelText(/Title/), { target: { value: "Ex 3" } });
		fireEvent.change(within(dialog).getByLabelText(/Due date/), { target: { value: "2026-11-25" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
		await waitFor(() => expect(mocks.assignHomeworkToSections).toHaveBeenCalled());
		expect(mocks.assignHomeworkToSections).toHaveBeenCalledWith({ sectionIds: [1, 2], subjectId: 1, title: "Ex 3", description: null, dueDate: "2026-11-25", attachmentRef: null });
	});

	it("shows only the selected academic year's homework, and keeps a row that carries no year", async () => {
		mocks.listHomework.mockResolvedValue([{ ...hw(1, 1, "This year"), academicYearId: 9 }, { ...hw(2, 1, "Last year"), academicYearId: 8 }, hw(3, 1, "No year")]);
		render(<HomeworkPanel scope={scope} academicYearId={9} />, { wrapper: MemoryRouter });
		expect(await screen.findByText("This year")).toBeInTheDocument();
		expect(screen.getByText("No year")).toBeInTheDocument();
		expect(screen.queryByText("Last year")).toBeNull();
	});

	it("opens a homework's own page, in the portal too", async () => {
		render(
			<MemoryRouter initialEntries={["/portal/teaching"]}>
				<HomeworkPanel scope={scope} />
			</MemoryRouter>,
		);
		expect((await screen.findAllByRole("link", { name: "Track" }))[0]).toHaveAttribute("href", "/portal/teaching/homework/1");
	});

	it("has no assign or menu for a caller who cannot write", async () => {
		const readOnly: LearningScope = { ...scope, sections: scope.sections.map((s) => ({ ...s, writableSubjectIds: [] })) };
		render(<HomeworkPanel scope={readOnly} />, { wrapper: MemoryRouter });
		expect(await screen.findAllByRole("link", { name: "View" })).toHaveLength(2);
		expect(screen.queryByRole("button", { name: "Assign" })).toBeNull();
		expect(screen.queryByRole("button", { name: /^Actions for/ })).toBeNull();
	});
});
