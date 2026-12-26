import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as tdsApi from "../../api/payrollTds";
import { TDS_LIMITATIONS, TDS_UNVERIFIED_BANNER, TdsSection } from "./TdsSection";

vi.mock("../../api/payrollTds", () => ({
	getTdsSettings: vi.fn(),
	saveTdsSettings: vi.fn(),
	getTdsSlabs: vi.fn(),
	saveTdsSlabs: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const settings: tdsApi.TdsSettings = {
	effectiveFrom: null, financialYearStart: null, tdsEnabled: false, newRegimeStandardDeduction: 75000, oldRegimeStandardDeduction: 50000,
	rebate87aNewLimit: 1200000, rebate87aNewMax: 60000, rebate87aOldLimit: 500000, rebate87aOldMax: 12500, cessRate: 4, noPanRate: 20, versions: [],
};

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(tdsApi.getTdsSettings).mockResolvedValue(settings);
	vi.mocked(tdsApi.getTdsSlabs).mockResolvedValue({
		financialYearStart: "2026-04-01", regime: "NEW", saved: false, slabsFromYear: null,
		slabs: [{ minIncome: 0, maxIncome: 400000, rate: 0 }, { minIncome: 400000, maxIncome: null, rate: 5 }],
	});
});
afterEach(() => vi.restoreAllMocks());

describe("TdsSection", () => {
	it("is off by default and always shows the unverified banner and the limitations", async () => {
		grant("PAYROLL_VIEW");
		render(<TdsSection />);
		expect(await screen.findByText(TDS_UNVERIFIED_BANNER)).toBeInTheDocument();
		expect(screen.getByText(TDS_LIMITATIONS)).toBeInTheDocument();
		expect(TDS_LIMITATIONS).toContain("marginal relief");
		expect(TDS_LIMITATIONS).toContain("employee PF");
		expect(await screen.findByRole("switch", { name: "Deduct income tax (TDS)" })).not.toBeChecked();
	});

	it("gives a view-only user a read-only form with no save buttons", async () => {
		grant("PAYROLL_VIEW");
		render(<TdsSection />);
		expect(await screen.findByRole("switch", { name: "Deduct income tax (TDS)" })).toBeDisabled();
		expect(screen.queryByRole("button", { name: "Save TDS settings" })).not.toBeInTheDocument();
		expect(await screen.findByText("No limit")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Save slabs" })).not.toBeInTheDocument();
	});

	it("lets a payroll manager save settings and slabs, and says when defaults are shown", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		render(<TdsSection />);
		expect(await screen.findByRole("button", { name: "Save TDS settings" })).toBeInTheDocument();
		expect(await screen.findByRole("button", { name: "Save slabs" })).toBeInTheDocument();
		expect(await screen.findByText(/No slabs are saved for this year yet/)).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Deduct income tax (TDS)" })).toBeEnabled();
	});

	it("clears the rows when the regime changes and ignores a late response for the old regime", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		let resolveNew: (v: tdsApi.TdsSlabs) => void = () => {};
		vi.mocked(tdsApi.getTdsSlabs).mockImplementation((regime) =>
			regime === "NEW"
				? new Promise((r) => { resolveNew = r; })
				: Promise.resolve({ financialYearStart: "2026-04-01", regime: "OLD", saved: true, slabsFromYear: null, slabs: [{ minIncome: 0, maxIncome: 250000, rate: 0 }] }),
		);
		render(<TdsSection />);
		const save = await screen.findByRole("button", { name: "Save slabs" });
		expect(save).toBeDisabled();
		fireEvent.mouseDown(screen.getByLabelText("Regime"));
		fireEvent.click(await screen.findByRole("option", { name: "Old regime" }));
		await waitFor(() => expect(screen.getByDisplayValue("250000")).toBeInTheDocument());
		resolveNew({ financialYearStart: "2026-04-01", regime: "NEW", saved: true, slabsFromYear: null, slabs: [{ minIncome: 0, maxIncome: 999999, rate: 0 }] });
		await new Promise((r) => setTimeout(r, 20));
		expect(screen.queryByDisplayValue("999999")).not.toBeInTheDocument();
		expect(screen.getByDisplayValue("250000")).toBeInTheDocument();
	});

	it("does not fetch for an empty year and blocks saving a slab with an empty required cell", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		render(<TdsSection />);
		await screen.findByDisplayValue("5");
		vi.mocked(tdsApi.getTdsSlabs).mockClear();
		fireEvent.change(screen.getByLabelText("Financial year starting April"), { target: { value: "" } });
		expect(tdsApi.getTdsSlabs).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Save slabs" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Financial year starting April"), { target: { value: "2026" } });
		await screen.findByDisplayValue("5");
		fireEvent.change(screen.getByDisplayValue("5"), { target: { value: "" } });
		fireEvent.click(screen.getByRole("button", { name: "Save slabs" }));
		expect(await screen.findByText(/Every slab needs/)).toBeInTheDocument();
		expect(tdsApi.saveTdsSlabs).not.toHaveBeenCalled();
	});
});
