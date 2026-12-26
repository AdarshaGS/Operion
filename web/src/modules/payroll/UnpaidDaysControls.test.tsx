import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import { UnpaidDaysControls } from "./UnpaidDaysControls";

vi.mock("../../api/payroll", () => ({
	setPayslipUnpaidDays: vi.fn(),
	resetPayslipUnpaidDays: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function slip(overrides: Partial<payrollApi.PayslipResponse> = {}): payrollApi.PayslipResponse {
	return {
		id: 9, runStatus: "DRAFT", calendarDays: 31, payableDays: 29, unpaidDays: 2, unpaidDaysSource: "AUTO", unpaidDaysNote: null,
		...overrides,
	} as payrollApi.PayslipResponse;
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("UnpaidDaysControls gating", () => {
	it("offers Adjust unpaid days to a payroll manager on a draft, but not Reset while the figure is automatic", () => {
		grant("PAYROLL_MANAGE");
		render(<UnpaidDaysControls payslip={slip()} onChanged={() => {}} />);
		expect(screen.getByRole("button", { name: "Adjust unpaid days" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Reset to automatic" })).not.toBeInTheDocument();
	});

	it("offers Reset to automatic for a manual override", () => {
		grant("PAYROLL_MANAGE");
		render(<UnpaidDaysControls payslip={slip({ unpaidDaysSource: "MANUAL" })} onChanged={() => {}} />);
		expect(screen.getByRole("button", { name: "Reset to automatic" })).toBeInTheDocument();
	});

	it.each(["SUBMITTED", "FINALIZED", "SUPERSEDED"] as const)("hides the controls when the run is %s", (runStatus) => {
		grant("PAYROLL_MANAGE");
		render(<UnpaidDaysControls payslip={slip({ runStatus })} onChanged={() => {}} />);
		expect(screen.queryByRole("button", { name: "Adjust unpaid days" })).not.toBeInTheDocument();
	});

	it("hides the controls from a view-only caller", () => {
		grant("PAYROLL_VIEW");
		render(<UnpaidDaysControls payslip={slip()} onChanged={() => {}} />);
		expect(screen.queryByRole("button", { name: "Adjust unpaid days" })).not.toBeInTheDocument();
	});

	it("requires a note and sends value and note", async () => {
		grant("PAYROLL_MANAGE");
		const updated = slip({ unpaidDays: 3.5, unpaidDaysSource: "MANUAL" });
		vi.mocked(payrollApi.setPayslipUnpaidDays).mockResolvedValue(updated);
		const onChanged = vi.fn();
		render(<UnpaidDaysControls payslip={slip()} onChanged={onChanged} />);
		fireEvent.click(screen.getByRole("button", { name: "Adjust unpaid days" }));
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/Unpaid days/), { target: { value: "3.5" } });
		fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Verified with HR" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(payrollApi.setPayslipUnpaidDays).toHaveBeenCalledWith(9, { unpaidDays: 3.5, note: "Verified with HR" }));
		await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated));
	});
});
