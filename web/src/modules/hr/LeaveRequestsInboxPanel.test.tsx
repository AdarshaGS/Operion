import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../api/leaveRequests", () => ({
	listLeaveRequests: vi.fn().mockResolvedValue([]),
	approveLeaveRequest: vi.fn(),
	rejectLeaveRequest: vi.fn(),
}));
vi.mock("../../api/leaveTypes", () => ({ listLeaveTypes: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/calendar", () => ({
	getCalendarDays: vi.fn().mockResolvedValue({
		nonWorkingDays: [
			{ date: "2026-12-25", kind: "HOLIDAY", label: "Christmas" },
			{ date: "2026-12-27", kind: "WEEKLY_OFF", label: "Sunday" },
		],
	}),
}));
vi.mock("./LeaveCoverPanel", () => ({ LeaveCoverPanel: () => null }));

import { LeaveRequestsInboxPanel } from "./LeaveRequestsInboxPanel";

describe("LeaveRequestsInboxPanel", () => {
	it("shows the empty note beside the heading and lists holidays one per row", async () => {
		render(
			<MemoryRouter>
				<LeaveRequestsInboxPanel />
			</MemoryRouter>,
		);
		expect(await screen.findByText("No pending leave requests")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		const holiday = await screen.findByText("Christmas");
		expect(holiday.closest("li")).not.toBeNull();
		expect(screen.queryByText("Sunday")).not.toBeInTheDocument();
	});
});
