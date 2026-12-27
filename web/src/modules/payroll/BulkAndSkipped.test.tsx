import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import { BulkSalaryStructurePage, type BulkSalaryStructureState } from "./BulkSalaryStructurePage";
import { PayrollRunsPanel } from "./PayrollRunsPanel";

vi.mock("../../api/payroll", () => ({
	listPayrollRuns: vi.fn(),
	generatePayrollRun: vi.fn(),
	previewPayrollRun: vi.fn(),
	listStaffForStructures: vi.fn(),
	listSalaryComponents: vi.fn(),
	bulkCreateSalaryStructures: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const staff = [
	{ staffProfileId: 1, employeeCode: "E1", name: "Asha Rao", hasStructure: false },
	{ staffProfileId: 2, employeeCode: "E2", name: "Ben Joseph", hasStructure: true },
	{ staffProfileId: 3, employeeCode: "E3", name: "Chitra Nair", hasStructure: false },
];

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(payrollApi.listPayrollRuns).mockResolvedValue([]);
	vi.mocked(payrollApi.listStaffForStructures).mockResolvedValue(staff);
	vi.mocked(payrollApi.listSalaryComponents).mockResolvedValue([]);
	vi.mocked(payrollApi.bulkCreateSalaryStructures).mockResolvedValue({ created: 2, skipped: [] });
	grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
});
afterEach(() => vi.restoreAllMocks());

describe("generate panel warning", () => {
	it("shows who will be left out and an expandable list", async () => {
		vi.mocked(payrollApi.previewPayrollRun).mockResolvedValue({
			includedCount: 2,
			skippedStaff: [
				{ staffProfileId: 1, employeeCode: "E1", name: "Asha Rao", reason: "NO_SALARY_STRUCTURE" },
				{ staffProfileId: 3, employeeCode: "E3", name: "Chitra Nair", reason: "NO_SALARY_STRUCTURE" },
			],
		});
		render(
			<MemoryRouter>
				<PayrollRunsPanel />
			</MemoryRouter>,
		);
		expect(await screen.findByText(/2 staff will be included\./)).toBeTruthy();
		expect(screen.getByText(/2 staff have no salary structure and will be left out/)).toBeTruthy();
		expect(screen.queryByText(/Asha Rao/)).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Show list" }));
		expect(screen.getByText(/Asha Rao \(E1\)/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Set up salary structures" })).toBeTruthy();
	});
});

function renderPage(state?: BulkSalaryStructureState) {
	render(
		<MemoryRouter initialEntries={[{ pathname: "/payroll/salary-setup", state }]}>
			<Routes>
				<Route path="/payroll/salary-setup" element={<BulkSalaryStructurePage />} />
				<Route path="/payroll" element={<PayrollRunsPanel />} />
				<Route path="/payroll/runs/7" element={<div>run 7</div>} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("BulkSalaryStructurePage", () => {
	it("opens from the payroll page as a page, not a popup, and Cancel goes back", async () => {
		vi.mocked(payrollApi.previewPayrollRun).mockResolvedValue({
			includedCount: 2,
			skippedStaff: [{ staffProfileId: 3, employeeCode: "E3", name: "Chitra Nair", reason: "NO_SALARY_STRUCTURE" }],
		});
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
		await screen.findByText(/2 staff will be included/);
		fireEvent.click(screen.getByRole("button", { name: "More payroll options" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Set up for multiple staff" }));
		expect(await screen.findByRole("button", { name: "Create for 1 staff" })).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("loads nothing and offers no form without PAYROLL_MANAGE", () => {
		grant("PAYROLL_VIEW");
		vi.mocked(payrollApi.listStaffForStructures).mockClear();
		renderPage();
		expect(screen.getByText(/don't have permission/)).toBeTruthy();
		expect(payrollApi.listStaffForStructures).not.toHaveBeenCalled();
	});

	it("filters to staff without a structure, gates submit and sends the selection", async () => {
		renderPage({ preselectedIds: [1], backTo: "/payroll/runs/7" });
		expect(await screen.findByText("Asha Rao")).toBeTruthy();
		expect(screen.queryByText("Ben Joseph")).toBeNull();

		const submit = screen.getByRole("button", { name: "Create for 1 staff" });
		expect((submit as HTMLButtonElement).disabled).toBe(true);

		fireEvent.click(screen.getByLabelText("Select all"));
		expect(screen.getByRole("button", { name: "Create for 2 staff" })).toBeTruthy();
		fireEvent.change(screen.getByLabelText(/Effective from/), { target: { value: "2026-12-01" } });
		fireEvent.change(screen.getByLabelText(/Basic amount/), { target: { value: "30000" } });
		fireEvent.click(screen.getByRole("button", { name: "Create for 2 staff" }));

		await waitFor(() =>
			expect(payrollApi.bulkCreateSalaryStructures).toHaveBeenCalledWith({
				staffProfileIds: expect.arrayContaining([1, 3]),
				effectiveFrom: "2026-12-01",
				basicAmount: 30000,
				lines: [],
				skipStaffWithStructure: true,
			}),
		);
		expect(await screen.findByText(/2 salary structures created/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		expect(screen.getByText("run 7")).toBeTruthy();
	});

	it("keeps the explanation behind the info icon beside the title", async () => {
		renderPage();
		await screen.findByText("Asha Rao");
		expect(screen.queryByText(/Everyone selected gets the same amounts/)).toBeNull();
		fireEvent.mouseOver(screen.getByRole("button", { name: "About this setup" }));
		expect(await screen.findByText(/Everyone selected gets the same amounts/)).toBeTruthy();
	});

	it("shows staff with a structure when the filter is turned off", async () => {
		renderPage();
		await screen.findByText("Asha Rao");
		fireEvent.click(screen.getByLabelText("Show only staff without a structure"));
		expect(screen.getByText("Ben Joseph")).toBeTruthy();
	});
});
