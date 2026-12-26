import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { setSelectedDate, todayIso } from "../../layout/selectedDate";

vi.mock("../../api/attendance", () => ({
	getStaffRoster: vi.fn(),
	getAttendanceDayStatus: vi.fn(),
	markStaffAttendanceBulk: vi.fn(async () => []),
	checkOutStaff: vi.fn(),
}));

import { getAttendanceDayStatus, getStaffRoster, markStaffAttendanceBulk } from "../../api/attendance";
import { StaffAttendancePanel } from "./StaffAttendancePanel";

const ROSTER = [
	{ personId: 1, name: "Tara Teacher", employeeCode: "E1", designation: "Teacher", attendance: null },
	{ personId: 2, name: "Omar Orgwide", employeeCode: "E2", designation: "Teacher", attendance: null },
];

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: () => true,
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(getStaffRoster).mockResolvedValue(ROSTER);
	vi.mocked(getAttendanceDayStatus).mockImplementation(async (_campusId, date) => ({
		date,
		working: true,
		kind: null,
		label: null,
	}));
	act(() => {
		setSelectedCampusId(3);
		setSelectedAcademicYearId(7);
	});
});

describe("StaffAttendancePanel", () => {
	it("loads the roster for the top-bar campus and year without a Load button", async () => {
		render(<StaffAttendancePanel />);
		expect(await screen.findByText("Tara Teacher")).toBeTruthy();
		expect(screen.getByText("Omar Orgwide")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Load" })).toBeNull();
		expect(screen.queryByLabelText("Campus")).toBeNull();
		expect(vi.mocked(getStaffRoster).mock.calls[0].slice(0, 2)).toEqual([3, 7]);
	});

	it("asks for a campus when none is picked", async () => {
		act(() => setSelectedCampusId(null));
		render(<StaffAttendancePanel />);
		expect(await screen.findByText(/Pick a campus in the top bar/)).toBeTruthy();
		expect(getStaffRoster).not.toHaveBeenCalled();
	});

	it("Save sends one bulk request for every unmarked row", async () => {
		render(<StaffAttendancePanel />);
		await screen.findByText("Tara Teacher");
		fireEvent.click(screen.getByRole("button", { name: "Mark all present" }));
		fireEvent.click(screen.getByRole("button", { name: "Save attendance" }));
		await waitFor(() => expect(markStaffAttendanceBulk).toHaveBeenCalledTimes(1));
		const request = vi.mocked(markStaffAttendanceBulk).mock.calls[0][0];
		expect(request.campusId).toBe(3);
		expect(request.marks.map((m) => [m.personId, m.status])).toEqual([
			[1, "PRESENT"],
			[2, "PRESENT"],
		]);
	});

	it("follows the top-bar date and has no date picker of its own", async () => {
		render(<StaffAttendancePanel />);
		await screen.findByText("Tara Teacher");
		expect(vi.mocked(getStaffRoster).mock.calls[0][2]).toBe(todayIso());
		expect(screen.queryByLabelText("Date")).toBeNull();
		expect(screen.queryByRole("button", { name: "Next day" })).toBeNull();
		act(() => setSelectedDate("2026-12-24"));
		await waitFor(() => expect(vi.mocked(getStaffRoster).mock.calls.at(-1)?.[2]).toBe("2026-12-24"));
		expect(vi.mocked(getAttendanceDayStatus).mock.calls.at(-1)).toEqual([3, "2026-12-24"]);
		act(() => setSelectedDate(todayIso()));
	});

	it("on a holiday it says why and offers no marking", async () => {
		vi.mocked(getAttendanceDayStatus).mockImplementation(async (_campusId, date) => ({
			date,
			working: false,
			kind: "HOLIDAY",
			label: "Christmas",
		}));
		render(<StaffAttendancePanel />);
		expect(await screen.findByText(/it is a holiday \(Christmas\)/)).toBeTruthy();
		expect(screen.getByText("Tara Teacher")).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Mark all present" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Save attendance" })).toBeNull();
		expect(screen.queryByLabelText("Status for Tara Teacher")).toBeNull();
	});
});
