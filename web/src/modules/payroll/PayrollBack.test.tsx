import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../auth/Can", () => ({ Can: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../../api/payroll", () => ({
	getPayrollRun: vi.fn(async () => ({
		id: 7, payYear: 2026, payMonth: 3, status: "DRAFT", supersedesRunId: null, payslipCount: 0,
		teacherTotals: { count: 0, gross: 0, deductions: 0, net: 0 }, staffTotals: { count: 0, gross: 0, deductions: 0, net: 0 }, warnings: [], skippedStaff: [], payslips: [],
	})),
	submitPayrollRun: vi.fn(),
	approvePayrollRun: vi.fn(),
	returnPayrollRun: vi.fn(),
	discardPayrollRun: vi.fn(),
	startPayrollCorrection: vi.fn(),
	getPayslip: vi.fn(async () => ({
		id: 9, payrollRunId: 7, payYear: 2026, payMonth: 3, runStatus: "FINALIZED", staffProfileId: 1, lines: [],
	})),
	addPayslipAdjustment: vi.fn(),
	removePayslipAdjustment: vi.fn(),
}));
vi.mock("./PayslipView", () => ({ PayslipView: () => <div>payslip body</div> }));

import { PayrollRunDetailPage } from "./PayrollRunDetailPage";
import { PayslipPage } from "./PayslipPage";

function renderAt(path: string) {
	render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/payroll" element={<div>PAYROLL PARENT</div>} />
				<Route path="/payroll/runs/:runId" element={path.includes("payslips") ? <div>RUN PARENT</div> : <PayrollRunDetailPage />} />
				<Route path="/payroll/payslips/:payslipId" element={<PayslipPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("payroll sub-page back arrows", () => {
	it("run detail goes to /payroll", async () => {
		renderAt("/payroll/runs/7");
		fireEvent.click(await screen.findByRole("button", { name: "Back to payroll" }));
		expect(await screen.findByText("PAYROLL PARENT")).toBeInTheDocument();
	});

	it("payslip goes to its payroll run, not /payroll", async () => {
		renderAt("/payroll/payslips/9");
		fireEvent.click(await screen.findByRole("button", { name: "Back to payroll run" }));
		expect(await screen.findByText("RUN PARENT")).toBeInTheDocument();
	});
});
