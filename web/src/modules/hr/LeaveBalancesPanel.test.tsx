import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

const navigate = vi.fn();
vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("../../api/academicYears", () => ({
	listAcademicYears: vi.fn().mockResolvedValue([{ id: 2, name: "2025-26", startDate: "", endDate: "", current: true, status: "OPEN" }]),
}));
vi.mock("../../api/departments", () => ({ listDepartments: vi.fn().mockResolvedValue([{ id: 9, name: "Science" }]) }));
vi.mock("../../api/leaveBalances", () => ({
	getLeaveBalanceOverview: vi.fn().mockResolvedValue({
		academicYearId: 2,
		leaveTypes: [{ id: 1, code: "CL", name: "Casual leave", defaultAnnualDays: 12, status: "ACTIVE", isUnpaid: false }],
		staff: [
			{ staffProfileId: 5, personName: "Asha Rao", employeeCode: "E5", departmentId: 9, departmentName: "Science", status: "ACTIVE",
				balances: [{ leaveTypeId: 1, allocatedDays: 12, usedDays: 4, pendingDays: 0, remainingDays: 8 }] },
			{ staffProfileId: 6, personName: "Ravi Iyer", employeeCode: "E6", departmentId: null, departmentName: null, status: "ACTIVE",
				balances: [{ leaveTypeId: 1, allocatedDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0 }] },
		],
	}),
	bulkAllocateLeaveBalance: vi.fn().mockResolvedValue({ allocatedCount: 1, allocatedDays: 10, staffProfileIds: [6], leaveTypeId: 1, academicYearId: 2 }),
}));

import { bulkAllocateLeaveBalance, getLeaveBalanceOverview } from "../../api/leaveBalances";
import { LeaveBalancesPanel } from "./LeaveBalancesPanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (c: string) => codes.includes(c),
		hasAnyPermission: (r: string[]) => r.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const renderPanel = () => render(<MemoryRouter><LeaveBalancesPanel /></MemoryRouter>);

afterEach(() => vi.restoreAllMocks());

describe("LeaveBalancesPanel", () => {
	it("shows remaining / allocated per leave type, filters, and opens the staff page on click", async () => {
		grant("HR_VIEW");
		renderPanel();
		expect(await screen.findByText("8 / 12")).toBeInTheDocument();
		expect(screen.getByText("0 / 0")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Search name or code"), { target: { value: "ravi" } });
		expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Search name or code"), { target: { value: "" } });
		fireEvent.click(screen.getByLabelText("Only staff with nothing allocated"));
		expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
		expect(screen.getByText("Ravi Iyer")).toBeInTheDocument();
		fireEvent.click(screen.getByText("Ravi Iyer"));
		expect(navigate).toHaveBeenCalledWith("/hr/staff/6?tab=leave");
		expect(screen.queryByRole("button", { name: /Bulk allocate/ })).not.toBeInTheDocument();
	});

	it("passes the department filter to the server", async () => {
		grant("HR_VIEW");
		renderPanel();
		await screen.findByText("8 / 12");
		fireEvent.mouseDown(screen.getByLabelText("Department"));
		fireEvent.click(await screen.findByRole("option", { name: "Science" }));
		await waitFor(() => expect(getLeaveBalanceOverview).toHaveBeenLastCalledWith(2, 9));
	});

	it("bulk allocates selected staff for a leave manager", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Ravi Iyer"));
		fireEvent.click(screen.getByRole("button", { name: "Bulk allocate (1)" }));
		fireEvent.mouseDown(screen.getByLabelText("Leave type"));
		fireEvent.click(await screen.findByRole("option", { name: "Casual leave" }));
		fireEvent.change(screen.getByLabelText("Allocate days"), { target: { value: "10" } });
		fireEvent.click(screen.getByRole("button", { name: "Allocate" }));
		await waitFor(() =>
			expect(bulkAllocateLeaveBalance).toHaveBeenCalledWith({ staffProfileIds: [6], leaveTypeId: 1, academicYearId: 2, allocatedDays: 10 }),
		);
		expect(await screen.findByText(/Allocated 10 day\(s\) to 1 staff/)).toBeInTheDocument();
	});

	it("only submits selected staff that are still visible, and clears the selection when the department changes", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Asha Rao"));
		fireEvent.click(screen.getByLabelText("Select Ravi Iyer"));
		expect(screen.getByRole("button", { name: "Bulk allocate (2)" })).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText("Search name or code"), { target: { value: "ravi" } });
		expect(screen.getByRole("button", { name: "Bulk allocate (1)" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Bulk allocate (1)" }));
		fireEvent.mouseDown(screen.getByLabelText("Leave type"));
		fireEvent.click(await screen.findByRole("option", { name: "Casual leave" }));
		fireEvent.change(screen.getByLabelText("Allocate days"), { target: { value: "10" } });
		fireEvent.click(screen.getByRole("button", { name: "Allocate" }));
		await waitFor(() =>
			expect(bulkAllocateLeaveBalance).toHaveBeenLastCalledWith({ staffProfileIds: [6], leaveTypeId: 1, academicYearId: 2, allocatedDays: 10 }),
		);
	});

	it("clears the selection when the department changes", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Ravi Iyer"));
		expect(screen.getByRole("button", { name: "Bulk allocate (1)" })).toBeInTheDocument();
		fireEvent.mouseDown(screen.getByLabelText("Department"));
		fireEvent.click(await screen.findByRole("option", { name: "Science" }));
		await waitFor(() => expect(screen.getByRole("button", { name: "Bulk allocate (0)" })).toBeDisabled());
	});

	it("requests the overview once on first load", async () => {
		grant("HR_VIEW");
		vi.mocked(getLeaveBalanceOverview).mockClear();
		renderPanel();
		await screen.findByText("8 / 12");
		await new Promise((r) => setTimeout(r, 20));
		expect(getLeaveBalanceOverview).toHaveBeenCalledTimes(1);
	});
});
