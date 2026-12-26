import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getTdsWorking } = vi.hoisted(() => ({ getTdsWorking: vi.fn() }));
vi.mock("../../api/payrollTds", () => ({ getTdsWorking }));
vi.mock("../../api/client", () => ({ ApiError: class ApiError extends Error {} }));

import { TDS_WORKING_NOTE, TdsWorkingPanel } from "./TdsWorkingPanel";

const working = {
	regime: "NEW", ytdTaxable: 0, currentGross: 150000, futureGross: 1650000, monthsAfterCurrent: 11, projectedIncome: 1800000,
	standardDeduction: 75000, declaredDeductions: 0, taxableIncome: 1725000,
	bands: [
		{ minIncome: 0, maxIncome: 400000, rate: 0, incomeInBand: 400000, tax: 0 },
		{ minIncome: 400000, maxIncome: 800000, rate: 5, incomeInBand: 400000, tax: 20000 },
	],
	slabTax: 145000, rebate: 0, cess: 5800, taxAfterCess: 150800, noPanRuleApplied: false, annualTax: 150800, ytdTds: 0,
	monthsRemainingIncludingCurrent: 12, monthlyTds: 12567, deducted: 12567, warning: null,
};

beforeEach(() => getTdsWorking.mockReset());

describe("TdsWorkingPanel", () => {
	it("shows the projected annual tax and TDS so far without loading the working", () => {
		render(<TdsWorkingPanel projectedAnnualTax={150800} ytdBefore={25000} workingPath="/x" />);
		expect(screen.getByText(/Projected annual tax/)).toBeInTheDocument();
		expect(screen.getByText(/TDS so far this year/)).toBeInTheDocument();
		expect(getTdsWorking).not.toHaveBeenCalled();
	});

	it("loads and shows the breakdown only when expanded", async () => {
		getTdsWorking.mockResolvedValue(working);
		render(<TdsWorkingPanel projectedAnnualTax={150800} ytdBefore={0} workingPath="/api/v1/payroll/payslips/9/tds-working" />);
		fireEvent.click(screen.getByRole("button", { name: "How was this calculated?" }));
		expect(await screen.findByText("Projected income for the year")).toBeInTheDocument();
		expect(getTdsWorking).toHaveBeenCalledWith("/api/v1/payroll/payslips/9/tds-working");
		expect(screen.getByText(TDS_WORKING_NOTE)).toBeInTheDocument();
		expect(screen.getByText("Annual tax")).toBeInTheDocument();
		expect(screen.getByText("Deducted on this payslip")).toBeInTheDocument();
	});

	it("offers no breakdown button when no path is given", () => {
		render(<TdsWorkingPanel projectedAnnualTax={0} ytdBefore={null} />);
		expect(screen.queryByRole("button", { name: "How was this calculated?" })).not.toBeInTheDocument();
	});
});
