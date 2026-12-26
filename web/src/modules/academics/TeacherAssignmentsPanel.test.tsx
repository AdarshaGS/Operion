import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/persons", () => ({
	listPersons: vi.fn().mockResolvedValue([
		{ id: 1, firstName: "Lakshmi", lastName: "Rao" },
		{ id: 2, firstName: "Aarav", lastName: "Student" },
		{ id: 3, firstName: "Old", lastName: "Teacher" },
	]),
}));
vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn().mockResolvedValue([
		{ id: 10, personId: 1, status: "ACTIVE" },
		{ id: 11, personId: 3, status: "EXITED" },
	]),
}));
vi.mock("../../api/subjects", () => ({ listSubjects: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/teacherAssignments", () => ({
	assignTeacher: vi.fn(),
	endTeacherAssignment: vi.fn(),
	listTeacherAssignmentsForSection: vi.fn().mockResolvedValue([]),
}));

import { TeacherAssignmentsPanel } from "./TeacherAssignmentsPanel";

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
});

describe("TeacherAssignmentsPanel", () => {
	it("offers only active staff in the teacher picker", async () => {
		render(<TeacherAssignmentsPanel sectionId={14} />);
		fireEvent.click(await screen.findByRole("button", { name: /Assign teacher/ }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /Teacher/ }));
		const listbox = await screen.findByRole("listbox");
		expect(await within(listbox).findByText(/Lakshmi Rao/)).toBeInTheDocument();
		expect(within(listbox).queryByText(/Aarav Student/)).not.toBeInTheDocument();
		expect(within(listbox).queryByText(/Old Teacher/)).not.toBeInTheDocument();
	});
});
