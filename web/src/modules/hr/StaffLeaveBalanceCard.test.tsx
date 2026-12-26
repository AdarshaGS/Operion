import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";

vi.mock("../../api/leaveBalances", async (orig) => ({
	...(await orig<typeof import("../../api/leaveBalances")>()),
	applyDefaultLeaveDays: vi.fn().mockResolvedValue({ academicYearId: 2, staffUpdated: 1, allocationsAdded: 1 }),
	getStaffLeaveBalances: vi.fn().mockResolvedValue({
		academicYearId: 2,
		leaveTypes: [
			{ id: 1, code: "CL", name: "Casual leave", defaultAnnualDays: 12, status: "ACTIVE", isUnpaid: false },
			{ id: 2, code: "LWP", name: "Leave without pay", defaultAnnualDays: null, status: "ACTIVE", isUnpaid: true },
		],
		staff: [
			{
				staffProfileId: 5, personName: "Asha Rao", employeeCode: "E5", departmentId: null, departmentName: null, status: "ACTIVE",
				balances: [
					{ leaveTypeId: 1, allocatedDays: 12, usedDays: 3, pendingDays: 1, remainingDays: 9, allocationSet: true },
					{ leaveTypeId: 2, allocatedDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0, allocationSet: false },
				],
			},
		],
	}),
	getLeaveCreditHistory: vi.fn(),
	allocateLeaveBalance: vi.fn().mockResolvedValue({}),
}));

import { allocateLeaveBalance, applyDefaultLeaveDays, getLeaveCreditHistory, getStaffLeaveBalances } from "../../api/leaveBalances";
import { StaffLeaveBalanceCard } from "./StaffLeaveBalanceCard";

const years = [
	{ id: 1, name: "2024-25", startDate: "", endDate: "", current: false, status: "CLOSED" },
	{ id: 2, name: "2025-26", startDate: "", endDate: "", current: true, status: "OPEN" },
];

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (c: string) => codes.includes(c),
		hasAnyPermission: (r: string[]) => r.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

afterEach(() => vi.restoreAllMocks());

describe("StaffLeaveBalanceCard", () => {
	it("lists every leave type for the current year without a Check button", async () => {
		grant("HR_VIEW");
		render(<StaffLeaveBalanceCard staffProfileId={5} academicYears={years} />);
		expect(await screen.findByText("Casual leave")).toBeInTheDocument();
		expect(getStaffLeaveBalances).toHaveBeenCalledWith(5, 2);
		expect(screen.getByText("Leave without pay")).toBeInTheDocument();
		expect(screen.getByText("Unpaid")).toBeInTheDocument();
		expect(screen.getByText("9")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Allocate|Adjust/ })).not.toBeInTheDocument();
	});

	it("offers Adjust/Allocate per row to a leave manager and saves through the existing endpoint", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		render(<StaffLeaveBalanceCard staffProfileId={5} academicYears={years} />);
		fireEvent.click(await screen.findByRole("button", { name: "Adjust" }));
		fireEvent.change(screen.getByLabelText("Allocate days"), { target: { value: "14" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(allocateLeaveBalance).toHaveBeenCalledWith({ staffProfileId: 5, leaveTypeId: 1, academicYearId: 2, allocatedDays: 14 }),
		);
		expect(await screen.findByRole("button", { name: "Allocate" })).toBeInTheDocument();
	});

	it("offers the missing default days for one person, to a leave manager only", async () => {
		const overview = (await getStaffLeaveBalances(5, 2)) as Awaited<ReturnType<typeof getStaffLeaveBalances>>;
		const types = [overview.leaveTypes[0], { id: 3, code: "SL", name: "Sick leave", defaultAnnualDays: 6, status: "ACTIVE", isUnpaid: false }];
		vi.mocked(getStaffLeaveBalances).mockResolvedValueOnce({ ...overview, leaveTypes: types });
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		render(<SuccessStampProvider><StaffLeaveBalanceCard staffProfileId={5} academicYears={years} /></SuccessStampProvider>);
		expect(await screen.findByText("Not set yet: Sick leave (6 days)")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Apply default days" }));
		await waitFor(() => expect(applyDefaultLeaveDays).toHaveBeenCalledWith({ staffProfileIds: [5], academicYearId: 2 }));
		expect(await screen.findByRole("status")).toHaveTextContent("Default leave days applied");
		await waitFor(() => expect(screen.queryByText(/Not set yet/)).not.toBeInTheDocument());
	});

	it("shows where monthly days came from, for monthly leave types only", async () => {
		const overview = (await getStaffLeaveBalances(5, 2)) as Awaited<ReturnType<typeof getStaffLeaveBalances>>;
		const earned = { id: 4, code: "EL", name: "Earned leave", defaultAnnualDays: null, status: "ACTIVE", isUnpaid: false, creditMethod: "MONTHLY" as const };
		vi.mocked(getStaffLeaveBalances).mockResolvedValueOnce({ ...overview, leaveTypes: [overview.leaveTypes[0], earned] });
		vi.mocked(getLeaveCreditHistory).mockResolvedValue({
			allocatedDays: 3, otherDays: 1, credits: [{ month: "2026-12-01", days: 2 }, { month: "2027-01-01", days: 0 }],
		});
		grant("HR_VIEW");
		render(<StaffLeaveBalanceCard staffProfileId={5} academicYears={years} />);
		fireEvent.click(await screen.findByRole("button", { name: "Earned leave history" }));
		expect(screen.queryByRole("button", { name: "Casual leave history", hidden: true })).not.toBeInTheDocument();
		expect(await screen.findByRole("row", { name: "December 2026 +2" })).toBeInTheDocument();
		expect(screen.getByRole("row", { name: "January 2027 (maximum balance reached) 0" })).toBeInTheDocument();
		expect(screen.getByRole("row", { name: "Set or changed by HR +1" })).toBeInTheDocument();
		expect(screen.getByRole("row", { name: "Total allocated 3" })).toBeInTheDocument();
		expect(getLeaveCreditHistory).toHaveBeenCalledWith(5, 4, 2);
	});
});
