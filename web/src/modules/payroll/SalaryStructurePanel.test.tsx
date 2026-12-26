import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import { SalaryStructurePanel } from "./SalaryStructurePanel";

vi.mock("../../api/payroll", () => ({
	listSalaryStructures: vi.fn(),
	listSalaryComponents: vi.fn(),
	createSalaryStructure: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(payrollApi.listSalaryStructures).mockResolvedValue([]);
	vi.mocked(payrollApi.listSalaryComponents).mockResolvedValue([]);
	vi.mocked(payrollApi.createSalaryStructure).mockResolvedValue({} as payrollApi.SalaryStructureResponse);
	grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
});
afterEach(() => vi.restoreAllMocks());

const latest: payrollApi.SalaryStructureResponse = {
	id: 9, staffProfileId: 5, effectiveFrom: "2026-12-01", basicAmount: 50000, arrearsFromMonth: null, arrearsSettled: false,
	lines: [
		{ componentId: 1, componentName: "Housing Allowance For Metro Cities", type: "EARNING", calculationBasis: "PERCENT_OF_BASIC", value: 40 },
		{ componentId: 2, componentName: "Professional tax", type: "DEDUCTION", calculationBasis: "FLAT", value: 200 },
	],
};

describe("SalaryStructurePanel readable and edit views", () => {
	it("shows the latest structure in full with totals, then a prefilled edit form", async () => {
		vi.mocked(payrollApi.listSalaryStructures).mockResolvedValue([latest]);
		vi.mocked(payrollApi.listSalaryComponents).mockResolvedValue([
			{ id: 1, name: "Housing Allowance For Metro Cities", type: "EARNING", calculationBasis: "PERCENT_OF_BASIC", status: "ACTIVE" },
			{ id: 2, name: "Professional tax", type: "DEDUCTION", calculationBasis: "FLAT", status: "ACTIVE" },
		]);
		render(<SalaryStructurePanel staffProfileId={5} />);
		expect(await screen.findByText("Housing Allowance For Metro Cities")).toBeTruthy();
		expect(screen.getByText("40% of basic")).toBeTruthy();
		expect(screen.getByText("20,000.00")).toBeTruthy();
		expect(screen.getByText("Gross earnings: 70,000.00")).toBeTruthy();
		expect(screen.getByText("Deductions: 200.00")).toBeTruthy();
		expect(screen.getByText("Net: 69,800.00")).toBeTruthy();
		expect(screen.queryByLabelText(/Effective from/)).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Edit salary structure" }));
		expect((await screen.findByLabelText(/Effective from/) as HTMLInputElement).value).toBe("");
		expect((screen.getByLabelText(/Basic amount/) as HTMLInputElement).value).toBe("50000");
		expect((screen.getByLabelText("Housing Allowance For Metro Cities") as HTMLInputElement).value).toBe("40");
		expect((screen.getByLabelText("Professional tax") as HTMLInputElement).value).toBe("200");
		expect(screen.getAllByText(/Leave blank to skip/).length).toBe(2);
	});
});

describe("SalaryStructurePanel arrears", () => {
	it("offers the arrears checkbox only for a past effective month and sends the choice", async () => {
		render(<SalaryStructurePanel staffProfileId={5} />);
		const effective = await screen.findByLabelText(/Effective from/);
		expect(screen.queryByLabelText(/Pay arrears for past months/)).toBeNull();

		fireEvent.change(effective, { target: { value: "2026-04-01" } });
		fireEvent.change(screen.getByLabelText(/Basic amount/), { target: { value: "31000" } });
		const checkbox = await screen.findByLabelText("Pay arrears for past months (from April 2026)");
		fireEvent.click(checkbox);
		fireEvent.click(screen.getByRole("button", { name: "Save structure" }));

		await waitFor(() =>
			expect(payrollApi.createSalaryStructure).toHaveBeenCalledWith(5, {
				effectiveFrom: "2026-04-01",
				basicAmount: 31000,
				lines: [],
				payArrears: true,
			}),
		);
	});

	it("does not offer arrears for a future effective month", async () => {
		render(<SalaryStructurePanel staffProfileId={5} />);
		fireEvent.change(await screen.findByLabelText(/Effective from/), { target: { value: "2099-01-01" } });
		expect(screen.queryByLabelText(/Pay arrears for past months/)).toBeNull();
	});
});
