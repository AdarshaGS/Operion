import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/attendance", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/attendance")>()),
	listMyPeriods: vi.fn(),
	getPeriodRoster: vi.fn(),
	savePeriodMarks: vi.fn(),
	submitPeriodRegister: vi.fn(),
}));
vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/studentSuspensions", () => ({
	listSuspendedInSection: vi.fn().mockResolvedValue([
		{ studentEnrollmentId: 11, studentId: 1, kind: "SUSPENSION", status: "ABSENT", excused: true, remarks: "Suspended" },
	]),
}));
vi.mock("../../utils/useSchoolClassLabel", () => ({ useSchoolClassLabel: () => () => "Class 5" }));

import { getPeriodRoster, listMyPeriods } from "../../api/attendance";
import { PeriodAttendancePanel } from "./PeriodAttendancePanel";

const slot = {
	sectionId: 5, sectionLabel: "Grade 5 A", date: "2026-02-02", periodId: 3, ordinal: 1, periodLabel: "Period 1",
	startTime: "09:00:00", endTime: "09:45:00", subjectId: 7, subjectName: "Maths", teacherPersonId: 9,
	teacherName: "Asha Rao", substituted: false, registerId: null, registerStatus: "NOT_STARTED" as const,
};

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: () => true,
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(listMyPeriods).mockResolvedValue([slot]);
	vi.mocked(getPeriodRoster).mockResolvedValue({
		period: slot,
		students: [
			{ studentEnrollmentId: 11, studentId: 1, rollNumber: 1, studentName: "Meera Nair", status: null, remark: null },
			{ studentEnrollmentId: 12, studentId: 2, rollNumber: 2, studentName: "Ravi Kumar", status: null, remark: null },
		],
	});
});

describe("PeriodAttendancePanel", () => {
	it("lists my periods, prefills suspended students and keeps Submit disabled until everyone is marked", async () => {
		render(<PeriodAttendancePanel />);
		fireEvent.click(screen.getByRole("button", { name: "My periods" }));
		await waitFor(() => expect(screen.getByText("Maths")).toBeTruthy());
		fireEvent.click(screen.getByRole("button", { name: "Mark" }));
		await waitFor(() => expect(screen.getByText("Meera Nair")).toBeTruthy());
		expect(screen.getByText("ABSENT")).toBeTruthy();
		expect((screen.getByRole("button", { name: "Submit" }) as HTMLButtonElement).disabled).toBe(true);
	});
});
