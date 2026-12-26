import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { setSelectedAcademicYearId } from "../../layout/selectedAcademicYear";

const navigate = vi.fn();
vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("../../api/departments", () => ({ listDepartments: vi.fn().mockResolvedValue([{ id: 9, name: "Science" }]) }));
vi.mock("../../api/leaveBalances", async (orig) => ({
	...(await orig<typeof import("../../api/leaveBalances")>()),
	getLeaveBalanceOverview: vi.fn(),
	bulkAllocateLeaveBalance: vi.fn(),
	applyDefaultLeaveDays: vi.fn(),
}));

import { applyDefaultLeaveDays, bulkAllocateLeaveBalance, getLeaveBalanceOverview, type LeaveTypeBalance } from "../../api/leaveBalances";
import { LeaveBalancesPanel } from "./LeaveBalancesPanel";

const unset = (leaveTypeId: number): LeaveTypeBalance => ({ leaveTypeId, allocatedDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0, allocationSet: false });
const overview = {
	academicYearId: 2,
	leaveTypes: [
		{ id: 1, code: "CL", name: "Casual leave", defaultAnnualDays: 12, status: "ACTIVE", isUnpaid: false },
		{ id: 2, code: "SL", name: "Sick leave", defaultAnnualDays: 6, status: "ACTIVE", isUnpaid: false },
		{ id: 3, code: "LWP", name: "Without pay", defaultAnnualDays: null, status: "ACTIVE", isUnpaid: true },
	],
	staff: [
		{ staffProfileId: 5, personName: "Asha Rao", employeeCode: "E5", departmentId: 9, departmentName: "Science", status: "ACTIVE",
			balances: [{ leaveTypeId: 1, allocatedDays: 12, usedDays: 4, pendingDays: 2, remainingDays: 8, allocationSet: true }, unset(2), unset(3)] },
		{ staffProfileId: 6, personName: "Ravi Iyer", employeeCode: "E6", departmentId: null, departmentName: null, status: "ACTIVE",
			balances: [unset(1), unset(2), unset(3)] },
		{ staffProfileId: 7, personName: "Zoya Khan", employeeCode: "E7", departmentId: null, departmentName: null, status: "ACTIVE",
			balances: [{ ...unset(1), allocationSet: true }, { leaveTypeId: 2, allocatedDays: 6, usedDays: 0, pendingDays: 0, remainingDays: 6, allocationSet: true }, unset(3)] },
	],
};

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (c: string) => codes.includes(c),
		hasAnyPermission: (r: string[]) => r.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function PanelWithToolbar() {
	const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
	return (
		<>
			<div ref={setToolbar} />
			<LeaveBalancesPanel toolbarContainer={toolbar} />
		</>
	);
}

const renderPanel = () => render(<SuccessStampProvider><MemoryRouter><PanelWithToolbar /></MemoryRouter></SuccessStampProvider>);

function searchFor(value: string) {
	const icon = screen.queryByRole("button", { name: "Search name or code" });
	if (icon) fireEvent.click(icon);
	fireEvent.change(screen.getByRole("textbox", { name: "Search name or code" }), { target: { value } });
}

async function pickFilter(label: string, option: string) {
	fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
	fireEvent.mouseDown(screen.getByLabelText(label));
	fireEvent.click(await screen.findByRole("option", { name: option }));
}

beforeEach(() => {
	setSelectedAcademicYearId(2);
	navigate.mockClear();
	vi.mocked(getLeaveBalanceOverview).mockReset().mockResolvedValue(overview);
	vi.mocked(bulkAllocateLeaveBalance).mockReset().mockResolvedValue({ allocatedCount: 1, allocatedDays: 10, staffProfileIds: [6], leaveTypeId: 1, academicYearId: 2 });
	vi.mocked(applyDefaultLeaveDays).mockReset().mockResolvedValue({ academicYearId: 2, staffUpdated: 2, allocationsAdded: 3 });
});
afterEach(() => {
	// Unmount first: changing the year would re-render the panel after its auth stub is gone.
	cleanup();
	setSelectedAcademicYearId(null);
	vi.restoreAllMocks();
});

describe("LeaveBalancesPanel", () => {
	it("tells not set from zero, shows pending days and opens the staff page", async () => {
		grant("HR_VIEW");
		renderPanel();
		expect(await screen.findByText("8 / 12")).toBeInTheDocument();
		expect(screen.getByText("2 pending")).toBeInTheDocument();
		expect(screen.queryByRole("columnheader", { name: "Code" })).not.toBeInTheDocument();
		expect(screen.queryByRole("columnheader", { name: "Department" })).not.toBeInTheDocument();
		expect(screen.getByText("0 / 0")).toBeInTheDocument();
		expect(screen.getAllByText("Not set")).toHaveLength(6);
		fireEvent.click(screen.getByText("Ravi Iyer"));
		expect(navigate).toHaveBeenCalledWith("/hr/staff/6?tab=leave");
	});

	it("offers no allocation controls without HR_LEAVE_MANAGE", async () => {
		grant("HR_VIEW");
		renderPanel();
		await screen.findByText("8 / 12");
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Leave balance actions" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Apply default days" })).not.toBeInTheDocument();
	});

	it("follows the top-bar year, has no year picker of its own and loads each year once", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Ravi Iyer"));
		expect(screen.queryByLabelText("Academic year")).not.toBeInTheDocument();
		expect(getLeaveBalanceOverview).toHaveBeenCalledTimes(1);
		act(() => setSelectedAcademicYearId(1));
		await waitFor(() => expect(getLeaveBalanceOverview).toHaveBeenLastCalledWith(1, undefined));
		expect(getLeaveBalanceOverview).toHaveBeenCalledTimes(2);
		await screen.findByText("8 / 12");
		expect(screen.queryByRole("button", { name: /Set days/ })).not.toBeInTheDocument();
	});

	it("does not load twice when the top bar settles on the year the server already picked", async () => {
		act(() => setSelectedAcademicYearId(null));
		grant("HR_VIEW");
		renderPanel();
		await screen.findByText("8 / 12");
		act(() => setSelectedAcademicYearId(2));
		expect(getLeaveBalanceOverview).toHaveBeenCalledTimes(1);
	});

	it("filters by partly and fully missing allocations, ignoring unpaid leave", async () => {
		grant("HR_VIEW");
		renderPanel();
		await screen.findByText("8 / 12");
		await pickFilter("Allocation", "Something not set");
		expect(screen.getByText("Asha Rao")).toBeInTheDocument();
		expect(screen.getByText("Ravi Iyer")).toBeInTheDocument();
		expect(screen.queryByText("Zoya Khan")).not.toBeInTheDocument();
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Allocation" }));
		fireEvent.click(await screen.findByRole("option", { name: "Nothing set" }));
		expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
		expect(screen.getByText("Ravi Iyer")).toBeInTheDocument();
	});

	it("passes the department to the server and clears the selection", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Ravi Iyer"));
		await pickFilter("Department", "Science");
		await waitFor(() => expect(getLeaveBalanceOverview).toHaveBeenLastCalledWith(2, 9));
		await screen.findByText("8 / 12");
		expect(screen.queryByText(/Set days/)).not.toBeInTheDocument();
	});

	it("select all covers only the staff shown, and the default days prefill the amount", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select all staff shown"));
		expect(screen.getByRole("button", { name: "Set days (3)" })).toBeInTheDocument();
		searchFor("ravi");
		fireEvent.click(screen.getByRole("button", { name: "Set days (1)" }));
		fireEvent.mouseDown(screen.getByLabelText("Leave type"));
		fireEvent.click(await screen.findByRole("option", { name: "Casual leave" }));
		expect(screen.getByLabelText("Days for the year")).toHaveValue(12);
		fireEvent.change(screen.getByLabelText("Days for the year"), { target: { value: "10" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(bulkAllocateLeaveBalance).toHaveBeenCalledWith({ staffProfileIds: [6], leaveTypeId: 1, academicYearId: 2, allocatedDays: 10 }));
		expect(await screen.findByText(/Allocated 10 day\(s\) to 1 staff/)).toBeInTheDocument();
	});

	it("previews and applies default days to everyone shown who is missing them", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		expect(await screen.findByText(/2 staff don't have their default leave days/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Leave balance actions" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Apply default days" }));
		expect(await screen.findByRole("row", { name: "Casual leave 12 days 1 staff" })).toBeInTheDocument();
		expect(screen.getByRole("row", { name: "Sick leave 6 days 2 staff" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Apply to 2 staff" }));
		await waitFor(() => expect(applyDefaultLeaveDays).toHaveBeenCalledWith({ staffProfileIds: [5, 6], academicYearId: 2 }));
		expect(await screen.findByRole("status")).toHaveTextContent("Default leave days applied to 2 staff");
	});

	it("applies default days to the ticked staff only, when some are ticked", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		fireEvent.click(await screen.findByLabelText("Select Ravi Iyer"));
		fireEvent.click(screen.getByRole("button", { name: "Apply default days" }));
		fireEvent.click(await screen.findByRole("button", { name: "Apply to 1 staff" }));
		await waitFor(() => expect(applyDefaultLeaveDays).toHaveBeenCalledWith({ staffProfileIds: [6], academicYearId: 2 }));
	});

	it("points to HR settings when no leave type has default days", async () => {
		vi.mocked(getLeaveBalanceOverview).mockResolvedValue({ ...overview, leaveTypes: overview.leaveTypes.map((t) => ({ ...t, defaultAnnualDays: null })) });
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderPanel();
		await screen.findByText("8 / 12");
		fireEvent.click(screen.getByRole("button", { name: "Leave balance actions" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Apply default days" }));
		expect(await screen.findByRole("link", { name: "Open HR settings" })).toHaveAttribute("href", "/hr?tab=settings");
	});
});
