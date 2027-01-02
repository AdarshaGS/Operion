import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as loansApi from "../../api/payrollLoans";
import { StaffLoansPanel } from "./StaffLoansPanel";

vi.mock("../../api/payrollLoans", () => ({
	listStaffLoans: vi.fn(),
	getStaffLoan: vi.fn(),
	createStaffLoan: vi.fn(),
	cancelStaffLoan: vi.fn(),
	closeStaffLoan: vi.fn(),
}));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn().mockResolvedValue([]) }));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function loan(overrides: Partial<loansApi.StaffLoanResponse> = {}): loansApi.StaffLoanResponse {
	return {
		id: 1, staffProfileId: 5, staffName: "Asha Rao", employeeCode: "EMP-1", campusId: null, loanType: "LOAN", principal: 10000,
		monthlyInstallment: 2500, startMonth: "2026-03-01", status: "ACTIVE", recoveredAmount: 0, outstanding: 10000,
		note: null, closeNote: null, createdAt: "2026-03-01T00:00:00Z", recoveries: [], ...overrides,
	};
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(loansApi.listStaffLoans).mockResolvedValue([loan()]);
});
afterEach(() => vi.restoreAllMocks());

describe("StaffLoansPanel RBAC (PAYROLL_MANAGE)", () => {
	it("shows New loan, Cancel and Close to a payroll manager", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		render(<StaffLoansPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "New loan" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
	});

	it("shows the table and Details but no change actions to a view-only user", async () => {
		grant("PAYROLL_VIEW");
		render(<StaffLoansPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Details" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "New loan" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();
	});

	it("offers only Close once something has been recovered", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		vi.mocked(loansApi.listStaffLoans).mockResolvedValue([loan({ recoveredAmount: 2500, outstanding: 7500 })]);
		render(<StaffLoansPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
	});
});
