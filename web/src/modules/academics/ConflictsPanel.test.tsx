import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/timetable", () => ({ listTimetableConflicts: vi.fn() }));

import { listTimetableConflicts, type TimetableConflictResponse } from "../../api/timetable";
import { ConflictsPanel } from "./ConflictsPanel";

const base: TimetableConflictResponse = {
	type: "TEACHER_UNAVAILABLE", severity: "ERROR", sectionId: 1, sectionName: "Grade 5 A", dayOfWeek: "MONDAY", periodId: 1,
	periodLabel: "Period 1", teacherId: 7, teacherName: "Asha Rao", roomId: null, roomName: null, subjectName: "Maths",
	message: "Asha Rao is marked unavailable on MONDAY",
};
const shortfall: TimetableConflictResponse = {
	...base, type: "QUOTA_SHORTFALL", severity: "WARNING", sectionId: 2, sectionName: "Grade 5 B", dayOfWeek: null, periodId: null,
	periodLabel: null, teacherId: null, teacherName: null, message: "Maths has 1 of 5 weekly periods placed",
};

beforeEach(() => {
	vi.mocked(listTimetableConflicts).mockReset();
});

describe("ConflictsPanel", () => {
	it("groups rows by severity, shows the count and filters by type and section", async () => {
		vi.mocked(listTimetableConflicts).mockResolvedValue([base, shortfall]);
		render(<ConflictsPanel />);

		expect(await screen.findByText("Asha Rao is marked unavailable on MONDAY")).toBeInTheDocument();
		expect(screen.getByLabelText("2 conflicts")).toBeInTheDocument();
		expect(screen.getByText("Errors (1)")).toBeInTheDocument();
		expect(screen.getByText("Warnings (1)")).toBeInTheDocument();

		fireEvent.mouseDown(screen.getByLabelText("Section"));
		fireEvent.click(within(await screen.findByRole("listbox")).getByText("Grade 5 B"));
		await waitFor(() => expect(screen.queryByText("Asha Rao is marked unavailable on MONDAY")).not.toBeInTheDocument());
		expect(screen.getByText("Maths has 1 of 5 weekly periods placed")).toBeInTheDocument();
	});

	it("shows an empty state when there are no conflicts", async () => {
		vi.mocked(listTimetableConflicts).mockResolvedValue([]);
		render(<ConflictsPanel />);
		expect(await screen.findByText("No conflicts found")).toBeInTheDocument();
	});
});
