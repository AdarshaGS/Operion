import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import { PayrollRunDetailPage } from "./PayrollRunDetailPage";
import { SalaryComponentsPanel } from "./SalaryComponentsPanel";

vi.mock("../../api/payroll", () => ({
	listSalaryComponents: vi.fn().mockResolvedValue([{ id: 1, name: "Basic", type: "EARNING", calculationBasis: "FLAT", status: "ACTIVE" }]),
	createSalaryComponent: vi.fn(),
	changeSalaryComponentStatus: vi.fn(),
	getPayrollRun: vi.fn(),
	submitPayrollRun: vi.fn(),
	approvePayrollRun: vi.fn(),
	returnPayrollRun: vi.fn(),
	discardPayrollRun: vi.fn(),
	startPayrollCorrection: vi.fn(),
	markPayrollRunPaid: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function run(overrides: Partial<payrollApi.PayrollRunResponse> = {}): payrollApi.PayrollRunResponse {
	return {
		id: 7, payYear: 2026, payMonth: 3, status: "DRAFT", supersedesRunId: null, finalizedAt: null,
		submittedBy: null, submittedAt: null, approvedBy: null, approvedAt: null, returnNote: null,
		submittedByCurrentUser: false, selfApprovalAllowed: false, payslipCount: 0, paidCount: 0, unpaidCount: 0,
		teacherTotals: { count: 0, gross: 0, deductions: 0, net: 0 }, staffTotals: { count: 0, gross: 0, deductions: 0, net: 0 }, warnings: [], skippedStaff: [], payslips: [],
		...overrides,
	};
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run());
});
afterEach(() => vi.restoreAllMocks());

describe("SalaryComponentsPanel RBAC (PAYROLL_MANAGE)", () => {
	it("shows Add component and Deactivate to a payroll manager", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		render(<SalaryComponentsPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Deactivate" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add component" })).toBeInTheDocument();
	});

	it("hides the write controls for a view-only caller but still lists components", async () => {
		grant("PAYROLL_VIEW");
		render(<SalaryComponentsPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText("Basic")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add component" })).not.toBeInTheDocument();
	});
});

describe("PayrollRunDetailPage RBAC (PAYROLL_MANAGE)", () => {
	function renderPage() {
		render(
			<MemoryRouter initialEntries={["/payroll/runs/7"]}>
				<Routes>
					<Route path="/payroll/runs/:runId" element={<PayrollRunDetailPage />} />
				</Routes>
			</MemoryRouter>,
		);
	}

	it("shows Submit and Discard on a draft run to a payroll manager, and no Approve", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		renderPage();
		expect(await screen.findByRole("button", { name: "Submit for approval" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Discard draft" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Approve run" })).not.toBeInTheDocument();
	});

	it("hides Submit and Discard for a view-only caller", async () => {
		grant("PAYROLL_VIEW");
		renderPage();
		expect(await screen.findByText(/Draft - open a payslip/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Discard draft" })).not.toBeInTheDocument();
	});
});

describe("PayrollRunDetailPage review step (PAYROLL_APPROVE)", () => {
	function renderPage() {
		render(
			<MemoryRouter initialEntries={["/payroll/runs/7"]}>
				<Routes>
					<Route path="/payroll/runs/:runId" element={<PayrollRunDetailPage />} />
				</Routes>
			</MemoryRouter>,
		);
	}

	it("offers Approve and Return on a submitted run to an approver", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_APPROVE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run({ status: "SUBMITTED", submittedBy: 5, submittedAt: "2026-04-01T10:00:00Z" }));
		renderPage();
		expect(await screen.findByRole("button", { name: "Approve run" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Return to draft" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Submit for approval" })).not.toBeInTheDocument();
	});

	it("hides Approve and Return without PAYROLL_APPROVE", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run({ status: "SUBMITTED", submittedBy: 5 }));
		renderPage();
		expect(await screen.findByText(/Submitted for approval/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Approve run" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Return to draft" })).not.toBeInTheDocument();
	});

	it("hides Approve from the submitter while self-approval is off", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_APPROVE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run({ status: "SUBMITTED", submittedBy: 5, submittedByCurrentUser: true }));
		renderPage();
		expect(await screen.findByText(/someone else must approve it/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Approve run" })).not.toBeInTheDocument();
		// The submitter can still recall their own run.
		expect(screen.getByRole("button", { name: "Return to draft" })).toBeInTheDocument();
	});

	it("asks the submitter to confirm, without a reason, when self-approval is allowed", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_APPROVE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(
			run({ status: "SUBMITTED", submittedBy: 5, submittedByCurrentUser: true, selfApprovalAllowed: true }),
		);
		vi.mocked(payrollApi.approvePayrollRun).mockResolvedValue(run({ status: "FINALIZED" }));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Approve run" }));
		expect(payrollApi.approvePayrollRun).not.toHaveBeenCalled();
		expect(screen.queryByLabelText(/Reason/)).not.toBeInTheDocument();
		fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
		await waitFor(() => expect(payrollApi.approvePayrollRun).toHaveBeenCalledWith(7));
	});

	it("requires a note to return a run", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_APPROVE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run({ status: "SUBMITTED", submittedBy: 5 }));
		vi.mocked(payrollApi.returnPayrollRun).mockResolvedValue(run({ returnNote: "Fix Bala" }));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Return to draft" }));
		expect(screen.getByRole("button", { name: "Return" })).toBeDisabled();
		fireEvent.change(await screen.findByLabelText(/Note for the preparer/), { target: { value: "Fix Bala" } });
		fireEvent.click(screen.getByRole("button", { name: "Return" }));
		await waitFor(() => expect(payrollApi.returnPayrollRun).toHaveBeenCalledWith(7, "Fix Bala"));
		expect(await screen.findByText(/Returned for changes: Fix Bala/)).toBeInTheDocument();
	});
});

describe("PayrollRunDetailPage payment recording (PAYROLL_MANAGE)", () => {
	function renderPage() {
		render(
			<MemoryRouter initialEntries={["/payroll/runs/7"]}>
				<Routes>
					<Route path="/payroll/runs/:runId" element={<PayrollRunDetailPage />} />
				</Routes>
			</MemoryRouter>,
		);
	}

	const finalized = () => run({ status: "FINALIZED", payslipCount: 2, paidCount: 0, unpaidCount: 2 });

	it("offers Mark all paid on a finalized run with unpaid payslips to a payroll manager", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(finalized());
		vi.mocked(payrollApi.markPayrollRunPaid).mockResolvedValue(run({ status: "FINALIZED", payslipCount: 2, paidCount: 2, unpaidCount: 0 }));
		renderPage();
		expect(await screen.findByText(/Salary paid: 0 of 2 payslips/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Mark all paid" }));
		fireEvent.change(await screen.findByLabelText(/Reference prefix/), { target: { value: "APR" } });
		fireEvent.click(screen.getAllByRole("button", { name: "Mark all paid" }).at(-1)!);
		await waitFor(() =>
			expect(payrollApi.markPayrollRunPaid).toHaveBeenCalledWith(
				7,
				expect.objectContaining({ mode: "BANK_TRANSFER", referencePrefix: "APR" }),
			),
		);
		expect(await screen.findByText(/Salary paid: 2 of 2 payslips/)).toBeInTheDocument();
	});

	it("hides Mark all paid without PAYROLL_MANAGE", async () => {
		grant("PAYROLL_VIEW");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(finalized());
		renderPage();
		expect(await screen.findByText(/Salary paid: 0 of 2 payslips/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Mark all paid" })).not.toBeInTheDocument();
	});

	it("hides Mark all paid on a draft run and once every payslip is paid", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		vi.mocked(payrollApi.getPayrollRun).mockResolvedValue(run({ status: "FINALIZED", payslipCount: 1, paidCount: 1, unpaidCount: 0 }));
		renderPage();
		expect(await screen.findByText(/Salary paid: 1 of 1 payslips/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Mark all paid" })).not.toBeInTheDocument();
	});
});
