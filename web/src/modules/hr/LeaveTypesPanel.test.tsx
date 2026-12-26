import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import * as AuthContext from "../../auth/AuthContext";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";

vi.mock("../../api/leaveTypes", () => ({ listLeaveTypes: vi.fn(), createLeaveType: vi.fn(), updateLeaveType: vi.fn(), deleteLeaveType: vi.fn() }));

import { deleteLeaveType, updateLeaveType, listLeaveTypes } from "../../api/leaveTypes";
import { LeaveTypesPanel } from "./LeaveTypesPanel";

const casual = { id: 4, code: "CL", name: "Casual leave", defaultAnnualDays: 12, status: "ACTIVE", isUnpaid: false, creditMethod: "YEARLY" as const, monthlyDays: null, creditFrom: null, maxBalance: null };

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (c: string) => codes.includes(c),
		hasAnyPermission: (r: string[]) => r.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const renderPanel = () => render(<SuccessStampProvider><LeaveTypesPanel /></SuccessStampProvider>);

async function chooseDelete() {
	fireEvent.click(await screen.findByRole("button", { name: "Actions for Casual leave" }));
	fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
	fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
}

beforeEach(() => {
	vi.mocked(listLeaveTypes).mockReset().mockResolvedValueOnce([casual]).mockResolvedValue([]);
	vi.mocked(deleteLeaveType).mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

it("deletes a leave type after confirming", async () => {
	grant("HR_LEAVE_TYPE_MANAGE");
	renderPanel();
	await chooseDelete();
	expect(await screen.findByRole("status")).toHaveTextContent("Leave type deleted");
	expect(deleteLeaveType).toHaveBeenCalledWith(4);
	await waitFor(() => expect(screen.queryByText("Casual leave")).not.toBeInTheDocument());
});

it("shows why a leave type could not be deleted", async () => {
	grant("HR_LEAVE_TYPE_MANAGE");
	vi.mocked(deleteLeaveType).mockRejectedValue(new ApiError(400, "Casual leave has 1 pending leave request(s)"));
	renderPanel();
	await chooseDelete();
	expect(await screen.findByText("Casual leave has 1 pending leave request(s)")).toBeInTheDocument();
	expect(screen.getByText("Casual leave")).toBeInTheDocument();
});

it("switches a leave type to monthly days", async () => {
	grant("HR_LEAVE_TYPE_MANAGE");
	vi.mocked(updateLeaveType).mockResolvedValue({ ...casual });
	vi.mocked(listLeaveTypes).mockReset().mockResolvedValueOnce([casual]).mockResolvedValue([{ ...casual, defaultAnnualDays: null, creditMethod: "MONTHLY", monthlyDays: 2, creditFrom: "2027-01-01" }]);
	renderPanel();
	expect(await screen.findByText("12 a year")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Actions for Casual leave" }));
	fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
	expect(screen.queryByLabelText(/Days per month/)).not.toBeInTheDocument();
	fireEvent.click(await screen.findByRole("radio", { name: "Every month" }));
	expect(screen.queryByLabelText(/Default annual days/)).not.toBeInTheDocument();
	fireEvent.change(screen.getByLabelText(/Days per month/), { target: { value: "2" } });
	fireEvent.change(screen.getByLabelText(/Start from/), { target: { value: "2027-01" } });
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	expect(await screen.findByText("2 a month")).toBeInTheDocument();
	expect(updateLeaveType).toHaveBeenCalledWith(4, {
		name: "Casual leave", isUnpaid: false, creditMethod: "MONTHLY", defaultAnnualDays: null, monthlyDays: 2, creditFrom: "2027-01-01", maxBalance: null,
	});
});

it("offers no actions without HR_LEAVE_TYPE_MANAGE", async () => {
	grant("HR_VIEW");
	renderPanel();
	await screen.findByText("Casual leave");
	expect(screen.queryByRole("button", { name: "Actions for Casual leave" })).not.toBeInTheDocument();
});
