import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/leaveBalances", () => ({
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
					{ leaveTypeId: 1, allocatedDays: 12, usedDays: 3, pendingDays: 1, remainingDays: 9 },
					{ leaveTypeId: 2, allocatedDays: 0, usedDays: 0, pendingDays: 0, remainingDays: 0 },
				],
			},
		],
	}),
	allocateLeaveBalance: vi.fn().mockResolvedValue({}),
}));

import { allocateLeaveBalance, getStaffLeaveBalances } from "../../api/leaveBalances";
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
});
