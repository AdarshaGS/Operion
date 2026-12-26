import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/attendance", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/attendance")>()),
	getMarkableSections: vi.fn(),
	getRegister: vi.fn(),
}));
vi.mock("../../api/attendanceOverview", () => ({ getAttendanceOverview: vi.fn() }));
vi.mock("../../api/enrollments", () => ({ listSectionEnrollments: vi.fn() }));
vi.mock("../../api/students", () => ({ listStudents: vi.fn() }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn() }));

import { getMarkableSections, getRegister } from "../../api/attendance";
import { listSectionEnrollments } from "../../api/enrollments";
import { listPersons } from "../../api/persons";
import { listStudents } from "../../api/students";
import { ClassRegisterPage } from "./ClassRegisterPage";

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: () => true,
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(getMarkableSections).mockResolvedValue({ scope: "ALL", sectionIds: [], schoolClassIds: [] });
	vi.mocked(listSectionEnrollments).mockResolvedValue([
		{ id: 21, studentId: 31, academicYearId: 1, sectionId: 11, schoolClassId: 1, rollNumber: 1, enrollmentStatus: "ACTIVE", current: true, enrolledDate: "2026-01-01", exitDate: null, feeClearanceStatus: "NOT_REQUIRED" },
	]);
	vi.mocked(listStudents).mockResolvedValue([{ id: 31, personId: 41 } as Awaited<ReturnType<typeof listStudents>>[number]]);
	vi.mocked(listPersons).mockResolvedValue([{ id: 41, firstName: "Asha", lastName: "Rao" } as Awaited<ReturnType<typeof listPersons>>[number]]);
	vi.mocked(getRegister).mockResolvedValue(null);
});

describe("ClassRegisterPage", () => {
	it("loads the section's student list on open, with no Load button or pickers", async () => {
		await act(async () => {
			render(
				<MemoryRouter initialEntries={[{ pathname: "/attendance/register/11", search: "?date=2026-02-02", state: { label: "Class 5 - A" } }]}>
					<Routes>
						<Route path="/attendance/register/:sectionId" element={<ClassRegisterPage />} />
					</Routes>
				</MemoryRouter>,
			);
		});

		expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
		expect(screen.getByText("Class 5 - A")).toBeInTheDocument();
		expect(listSectionEnrollments).toHaveBeenCalledWith(11);
		expect(getRegister).toHaveBeenCalledWith(11, "2026-02-02");
		expect(screen.queryByRole("button", { name: "Load" })).not.toBeInTheDocument();
		expect(screen.queryByRole("combobox", { name: "Class" })).not.toBeInTheDocument();
		await waitFor(() => expect(screen.getByRole("button", { name: "Mark all present" })).toBeEnabled());
	});
});
