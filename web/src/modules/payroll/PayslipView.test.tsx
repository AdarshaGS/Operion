import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { downloadFile } = vi.hoisted(() => ({ downloadFile: vi.fn() }));
vi.mock("../../api/client", () => ({
	downloadFile,
	ApiError: class ApiError extends Error {
		status: number;
		constructor(status: number, message: string) {
			super(message);
			this.status = status;
		}
	},
}));

import type { PayslipResponse } from "../../api/payroll";
import { ApiError } from "../../api/client";
import { PayslipView } from "./PayslipView";

const payslip: PayslipResponse = {
	id: 9, payrollRunId: 7, payYear: 2026, payMonth: 3, runStatus: "FINALIZED", staffProfileId: 1, employeeCode: "EMP-1",
	staffName: "Meera Nair", designationName: null, departmentName: null, teacher: true, basicAmount: 20000, grossEarnings: 20000,
	totalDeductions: 0, netPay: 20000, paymentStatus: "UNPAID", paidOn: null, paymentMode: null, paymentReference: null, previouslyPaidAmount: null, previouslyPaidOn: null, previouslyPaidReference: null, outstandingAmount: 20000, recoverAmount: null, calendarDays: 31, payableDays: 31, unpaidDays: null, unpaidDaysSource: null, unpaidDaysNote: null, arrearsAmount: 0, arrearsWarning: null, employerPf: null, employerEsi: null, pfWage: null, esiWage: null, tdsProjectedAnnualTax: null, tdsYtdBefore: null, lines: [],
} as PayslipResponse;

describe("PayslipView unpaid days", () => {
	it("shows unpaid days with their source only when there are some", () => {
		const { rerender } = render(<PayslipView payslip={payslip} />);
		expect(screen.queryByText(/Unpaid days/)).toBeNull();
		rerender(<PayslipView payslip={{ ...payslip, payableDays: 29, unpaidDays: 2, unpaidDaysSource: "MANUAL", unpaidDaysNote: "HR verified" }} />);
		expect(screen.getByText("Unpaid days 2")).toBeTruthy();
		expect(screen.getByText("MANUAL")).toBeTruthy();
		expect(screen.getByText("Adjustment note: HR verified")).toBeTruthy();
	});
});

describe("PayslipView arrears", () => {
	it("shows the arrears line with its per-month breakdown", () => {
		const lines: PayslipResponse["lines"] = [
			{ id: 1, label: "Basic", type: "EARNING", source: "BASIC", amount: 20000, note: null },
			{ id: 2, label: "Arrears (Apr\u2013May 2026)", type: "EARNING", source: "ARREARS", amount: 2400, note: "Apr 2026: 1,200.00; May 2026: 1,200.00" },
		];
		render(<PayslipView payslip={{ ...payslip, arrearsAmount: 2400, lines }} />);
		expect(screen.getByText("Arrears (Apr\u2013May 2026)")).toBeTruthy();
		expect(screen.getByText("Apr 2026: 1,200.00; May 2026: 1,200.00")).toBeTruthy();
	});
});

describe("PayslipView payable days", () => {
	it("shows payable days only when prorated", () => {
		const { rerender } = render(<PayslipView payslip={payslip} />);
		expect(screen.queryByText(/Payable days/)).toBeNull();
		rerender(<PayslipView payslip={{ ...payslip, payableDays: 21 }} />);
		expect(screen.getByText("Payable days 21 / 31")).toBeTruthy();
	});
});

describe("PayslipView PDF download", () => {
	beforeEach(() => downloadFile.mockReset());

	it("shows no button without pdfPath", () => {
		render(<PayslipView payslip={payslip} />);
		expect(screen.queryByRole("button", { name: "Download PDF" })).toBeNull();
	});

	it("downloads the PDF from pdfPath", async () => {
		downloadFile.mockResolvedValue(undefined);
		render(<PayslipView payslip={payslip} pdfPath="/api/v1/me/payslips/9/pdf" />);
		fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
		await waitFor(() => expect(downloadFile).toHaveBeenCalledWith("/api/v1/me/payslips/9/pdf", "payslip-EMP-1-2026-03.pdf"));
	});

	it("shows the server error when the download fails", async () => {
		// A thenable, not a real rejected promise: vitest reports a rejecting mock's promise as an unhandled error.
		downloadFile.mockReturnValue({ catch: (handler: (err: unknown) => void) => handler(new ApiError(404, "No such payslip for this user")) });
		render(<PayslipView payslip={payslip} pdfPath="/x" />);
		fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
		expect(await screen.findByText("No such payslip for this user")).toBeTruthy();
	});
});

describe("PayslipView TDS", () => {
	it("shows the projected annual tax only when TDS applied, and offers the breakdown only with a path", () => {
		const { rerender } = render(<PayslipView payslip={payslip} tdsWorkingPath="/x" />);
		expect(screen.queryByText(/Projected annual tax/)).toBeNull();
		rerender(<PayslipView payslip={{ ...payslip, tdsProjectedAnnualTax: 42000, tdsYtdBefore: 3500 }} tdsWorkingPath="/x" />);
		expect(screen.getByText(/Projected annual tax/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "How was this calculated?" })).toBeTruthy();
		rerender(<PayslipView payslip={{ ...payslip, tdsProjectedAnnualTax: 42000, tdsYtdBefore: 3500 }} />);
		expect(screen.queryByRole("button", { name: "How was this calculated?" })).toBeNull();
	});
});
