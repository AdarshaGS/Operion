import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import * as reportsApi from "../../api/payrollReports";
import { PayrollReportsPanel } from "./PayrollReportsPanel";

vi.mock("../../api/payroll", () => ({ listPayrollRuns: vi.fn() }));
vi.mock("../../api/payrollReports", () => ({
	getComponentSummary: vi.fn().mockResolvedValue([{ label: "Basic", type: "EARNING", total: 1000, count: 1 }]),
	getDepartmentSummary: vi.fn().mockResolvedValue([]),
	getBankFilePreview: vi.fn().mockResolvedValue({ readyCount: 1, missing: [{ employeeCode: "E2", staffName: "Ravi" }] }),
	downloadSalaryRegister: vi.fn(),
	downloadBankFile: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function withRun(status: string) {
	vi.mocked(payrollApi.listPayrollRuns).mockResolvedValue([{ id: 7, payYear: 2026, payMonth: 3, status }] as unknown as payrollApi.PayrollRunResponse[]);
}

beforeEach(() => vi.mocked(reportsApi.getBankFilePreview).mockClear());
afterEach(() => vi.restoreAllMocks());

describe("PayrollReportsPanel bank file gating", () => {
	it("shows the bank file button and missing names with both permissions on a finalized run", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE", "HR_PAYROLL_VIEW");
		withRun("FINALIZED");
		render(<PayrollReportsPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Download bank transfer file" })).toBeInTheDocument();
		expect(await screen.findByText(/Ravi \(E2\)/)).toBeInTheDocument();
	});

	it("hides it without HR_PAYROLL_VIEW and never requests the preview", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		withRun("FINALIZED");
		render(<PayrollReportsPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Download salary register" })).toBeInTheDocument();
		await waitFor(() => expect(reportsApi.getComponentSummary).toHaveBeenCalled());
		expect(screen.queryByRole("button", { name: "Download bank transfer file" })).not.toBeInTheDocument();
		expect(reportsApi.getBankFilePreview).not.toHaveBeenCalled();
	});

	it("hides it for a non-finalized run", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE", "HR_PAYROLL_VIEW");
		withRun("DRAFT");
		render(<PayrollReportsPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Download salary register" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Download bank transfer file" })).not.toBeInTheDocument();
	});
});
