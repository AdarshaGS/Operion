import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as loansApi from "../../api/payrollLoans";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { CloseLoanPage, LoanDetailPage, NewLoanPage } from "./LoanPages";
import { PayrollMenu } from "./PayrollMenu";
import { StaffLoansPanel } from "./StaffLoansPanel";

vi.mock("../../api/payrollLoans", () => ({ listStaffLoans: vi.fn(), getStaffLoan: vi.fn(), createStaffLoan: vi.fn(), cancelStaffLoan: vi.fn(), closeStaffLoan: vi.fn() }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn(async () => [{ id: 1, firstName: "Asha", lastName: "Rao" }, { id: 2, firstName: "Ben", lastName: "Joseph" }]) }));
vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn(async () => [
		{ id: 5, personId: 1, employeeCode: "E1", campusId: 9, status: "ACTIVE" },
		{ id: 6, personId: 2, employeeCode: "E2", campusId: 10, status: "ACTIVE" },
	]),
}));

const loan: loansApi.StaffLoanResponse = {
	id: 1, staffProfileId: 5, staffName: "Asha Rao", employeeCode: "E1", campusId: 9, loanType: "LOAN", principal: 10000, monthlyInstallment: 2500,
	startMonth: "2026-03-01", status: "ACTIVE", recoveredAmount: 0, outstanding: 10000, note: null, closeNote: null, createdAt: "2026-03-01T00:00:00Z", recoveries: [],
};

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function Where() {
	const { pathname, search } = useLocation();
	return <div data-testid="where">{pathname + search}</div>;
}
const where = () => screen.getByTestId("where").textContent;

function renderAt(path: string) {
	render(
		<MemoryRouter initialEntries={[path]}>
			<Where />
			<Routes>
				<Route path="/payroll" element={<PayrollMenu onBulkSetup={() => {}} />} />
				<Route path="/payroll/loans" element={<StaffLoansPanel />} />
				<Route path="/payroll/loans/new" element={<NewLoanPage />} />
				<Route path="/payroll/loans/:loanId" element={<LoanDetailPage />} />
				<Route path="/payroll/loans/:loanId/close" element={<CloseLoanPage />} />
				<Route path="*" element={null} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
	vi.mocked(loansApi.listStaffLoans).mockResolvedValue([loan]);
	vi.mocked(loansApi.getStaffLoan).mockResolvedValue(loan);
	vi.mocked(loansApi.createStaffLoan).mockReset().mockResolvedValue(loan);
	vi.mocked(loansApi.closeStaffLoan).mockReset().mockResolvedValue(loan);
});
afterEach(() => setSelectedCampusId(null));

it.each([
	["Salary components", "/payroll/components"],
	["Loans", "/payroll/loans"],
	["Statutory", "/payroll/statutory"],
	["Reports", "/payroll/reports"],
])("the three-dots menu opens %s as its own page", async (label, path) => {
	renderAt("/payroll");
	fireEvent.click(screen.getByRole("button", { name: "More payroll options" }));
	fireEvent.click(screen.getByRole("menuitem", { name: label }));
	await waitFor(() => expect(where()).toBe(path));
});

it("lists only the selected campus's loans, plus staff with no campus", async () => {
	vi.mocked(loansApi.listStaffLoans).mockResolvedValue([
		loan,
		{ ...loan, id: 2, staffName: "Ben Joseph", employeeCode: "E2", campusId: 10 },
		{ ...loan, id: 3, staffName: "Chitra Nair", employeeCode: "E3", campusId: null },
	]);
	setSelectedCampusId(9);
	renderAt("/payroll/loans");
	expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
	expect(screen.getByText(/Chitra Nair/)).toBeInTheDocument();
	expect(screen.queryByText(/Ben Joseph/)).not.toBeInTheDocument();
	act(() => setSelectedCampusId(null));
	expect(screen.getByText(/Ben Joseph/)).toBeInTheDocument();
});

it("drops a slow answer for an earlier status", async () => {
	let answerActive: (rows: loansApi.StaffLoanResponse[]) => void = () => {};
	vi.mocked(loansApi.listStaffLoans).mockImplementation((filter) =>
		filter?.status === "ACTIVE" ? new Promise((resolve) => (answerActive = resolve)) : Promise.resolve([{ ...loan, staffName: "Ben Joseph", status: "CLOSED" }]),
	);
	renderAt("/payroll/loans");
	fireEvent.mouseDown(screen.getByRole("combobox", { name: "Status" }));
	fireEvent.click(await screen.findByRole("option", { name: "Closed" }));
	expect(await screen.findByText(/Ben Joseph/)).toBeInTheDocument();
	await act(async () => answerActive([loan]));
	expect(screen.getByText(/Ben Joseph/)).toBeInTheDocument();
	expect(screen.queryByText(/Asha Rao/)).not.toBeInTheDocument();
});

it("hides bulk setup in the menu from a view-only user", () => {
	grant("PAYROLL_VIEW");
	renderAt("/payroll");
	fireEvent.click(screen.getByRole("button", { name: "More payroll options" }));
	expect(screen.getByRole("menuitem", { name: "Loans" })).toBeInTheDocument();
	expect(screen.queryByRole("menuitem", { name: "Set up for multiple staff" })).toBeNull();
});

it("opens loan details as a page and Back keeps the status filter", async () => {
	renderAt("/payroll/loans?status=ALL");
	fireEvent.click(await screen.findByRole("button", { name: "Details" }));
	expect(await screen.findByRole("heading", { name: "Loan - Asha Rao" })).toBeInTheDocument();
	expect(screen.queryByRole("dialog")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Back to loans" }));
	expect(where()).toBe("/payroll/loans?status=ALL");
});

it("closes a loan from its own page and returns to the list", async () => {
	renderAt("/payroll/loans");
	fireEvent.click(await screen.findByRole("button", { name: "Close" }));
	fireEvent.change(await screen.findByLabelText(/Reason/), { target: { value: "Settled in cash" } });
	fireEvent.click(screen.getByRole("button", { name: "Close loan" }));
	await waitFor(() => expect(where()).toBe("/payroll/loans?status=ACTIVE"));
	expect(loansApi.closeStaffLoan).toHaveBeenCalledWith(1, "Settled in cash");
});

it("creates a loan from its own page, offering only the selected campus's staff", async () => {
	setSelectedCampusId(9);
	renderAt("/payroll/loans/new");
	await waitFor(() => expect(screen.getByRole("combobox", { name: /Staff member/ })).toBeInTheDocument());
	await waitFor(() => {
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /Staff member/ }));
		expect(screen.getByRole("option", { name: "Asha Rao (E1)" })).toBeInTheDocument();
	});
	expect(screen.queryByRole("option", { name: "Ben Joseph (E2)" })).toBeNull();
	fireEvent.click(screen.getByRole("option", { name: "Asha Rao (E1)" }));
	fireEvent.change(screen.getByLabelText(/Principal/), { target: { value: "10000" } });
	fireEvent.change(screen.getByLabelText(/Monthly instalment/), { target: { value: "2500" } });
	fireEvent.click(screen.getByRole("button", { name: "Create" }));
	await waitFor(() => expect(where()).toBe("/payroll/loans"));
	expect(loansApi.createStaffLoan).toHaveBeenCalledWith(expect.objectContaining({ staffProfileId: 5, principal: 10000, monthlyInstallment: 2500 }));
});

it("offers no form on the loan pages without PAYROLL_MANAGE", () => {
	grant("PAYROLL_VIEW");
	renderAt("/payroll/loans/new");
	expect(screen.getByText(/don't have permission/)).toBeInTheDocument();
	expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
});
