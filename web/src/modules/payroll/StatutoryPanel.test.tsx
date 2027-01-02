import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as statutoryApi from "../../api/payrollStatutory";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { StaffStatutoryPage } from "./StaffStatutoryPage";
import { StatutoryPanel, UNVERIFIED_BANNER } from "./StatutoryPanel";

vi.mock("../../api/payrollStatutory", () => ({
	getStatutorySettings: vi.fn(),
	saveStatutorySettings: vi.fn(),
	getPtSlabs: vi.fn(),
	savePtSlabs: vi.fn(),
	listStaffStatutory: vi.fn(),
	getStaffStatutory: vi.fn(),
	saveStaffStatutory: vi.fn(),
}));
vi.mock("../../api/payrollTds", () => ({
	getTdsSettings: vi.fn().mockResolvedValue({
		effectiveFrom: null, financialYearStart: null, tdsEnabled: false, newRegimeStandardDeduction: 75000, oldRegimeStandardDeduction: 50000,
		rebate87aNewLimit: 1200000, rebate87aNewMax: 60000, rebate87aOldLimit: 500000, rebate87aOldMax: 12500, cessRate: 4, noPanRate: 20, versions: [],
	}),
	saveTdsSettings: vi.fn(),
	getTdsSlabs: vi.fn().mockResolvedValue({ financialYearStart: "2026-04-01", regime: "NEW", saved: false, slabsFromYear: null, slabs: [] }),
	saveTdsSlabs: vi.fn(),
}));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn().mockResolvedValue([]) }));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const settings: statutoryApi.StatutorySettings = {
	effectiveFrom: null, pfEnabled: false, esiEnabled: false, ptEnabled: false, pfEmployeeRate: 12, pfEmployerRate: 12, pfWageCeiling: 15000,
	pfCapAtCeiling: true, esiEmployeeRate: 0.75, esiEmployerRate: 3.25, esiWageThreshold: 21000, ptState: null, ptSlabsConfigured: false,
	defaultStates: ["Karnataka"], versions: [],
};

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(statutoryApi.getStatutorySettings).mockResolvedValue(settings);
	vi.mocked(statutoryApi.getPtSlabs).mockResolvedValue({ state: null, effectiveFrom: null, slabs: [] });
	vi.mocked(statutoryApi.listStaffStatutory).mockResolvedValue([
		{ staffProfileId: 5, employeeCode: "EMP-1", campusId: null, staffName: "Asha Rao", pan: "******234F", uan: null, esiNumber: null, pfOptOut: false, taxRegime: "NEW", oldRegimeAnnualDeclared: null, exists: true },
	]);
});
afterEach(() => {
	act(() => setSelectedCampusId(null));
	vi.restoreAllMocks();
});

describe("StatutoryPanel", () => {
	it("always shows the unverified-rates banner, with every toggle off by default", async () => {
		grant("PAYROLL_VIEW");
		render(<StatutoryPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(UNVERIFIED_BANNER)).toBeInTheDocument();
		expect(UNVERIFIED_BANNER).toBe("Rates are defaults for convenience and have not been verified. Confirm with your CA before enabling.");
		const switches = await screen.findAllByRole("switch");
		const toggles = switches.filter((s) => ["Provident Fund (PF)", "Employees' State Insurance (ESI)", "Professional Tax (PT)"].includes(s.closest("label")?.textContent ?? ""));
		expect(toggles).toHaveLength(3);
		toggles.forEach((toggle) => expect(toggle).not.toBeChecked());
	});

	it("gives a view-only user a read-only form: no save, no add/edit, PAN masked", async () => {
		grant("PAYROLL_VIEW");
		render(<StatutoryPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
		expect(screen.getByText("******234F")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Save settings" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add details" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
		expect(await screen.findByRole("switch", { name: "Provident Fund (PF)" })).toBeDisabled();
	});

	it("lets a payroll manager save settings but needs HR_PAYROLL_VIEW to edit staff details", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE");
		render(<StatutoryPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Save settings" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add details" })).not.toBeInTheDocument();
	});

	it("lets a manager who can see payroll details add and edit staff details", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE", "HR_PAYROLL_VIEW");
		render(<StatutoryPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByRole("button", { name: "Add details" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
	});

	it("lists only the selected campus's staff details", async () => {
		grant("PAYROLL_VIEW");
		const row = { staffProfileId: 5, employeeCode: "EMP-1", campusId: 9 as number | null, staffName: "Asha Rao", pan: null, uan: null, esiNumber: null, pfOptOut: false, taxRegime: "NEW" as const, oldRegimeAnnualDeclared: null, exists: true };
		vi.mocked(statutoryApi.listStaffStatutory).mockResolvedValue([row, { ...row, staffProfileId: 6, campusId: 10, staffName: "Ben Joseph" }]);
		setSelectedCampusId(9);
		render(<StatutoryPanel />, { wrapper: MemoryRouter });
		expect(await screen.findByText(/Asha Rao/)).toBeInTheDocument();
		expect(screen.queryByText(/Ben Joseph/)).not.toBeInTheDocument();
	});

	it("starts a fresh form when the address moves to another person", async () => {
		grant("PAYROLL_VIEW", "PAYROLL_MANAGE", "HR_PAYROLL_VIEW");
		vi.mocked(statutoryApi.getStaffStatutory).mockImplementation(async (id) => ({
			staffProfileId: id, employeeCode: `EMP-${id}`, campusId: null, staffName: `Person ${id}`, pan: null, uan: String(id).repeat(12), esiNumber: null,
			pfOptOut: false, taxRegime: "NEW", oldRegimeAnnualDeclared: null, exists: true,
		}));
		vi.mocked(statutoryApi.saveStaffStatutory).mockClear();
		render(
			<MemoryRouter initialEntries={["/payroll/statutory/staff/5"]}>
				<Link to="/payroll/statutory/staff/6">other</Link>
				<Routes>
					<Route path="/payroll/statutory/staff/:staffProfileId" element={<StaffStatutoryPage />} />
					<Route path="*" element={null} />
				</Routes>
			</MemoryRouter>,
		);
		await waitFor(() => expect(screen.getByLabelText("UAN")).toHaveValue("555555555555"));
		fireEvent.click(screen.getByRole("link", { name: "other" }));
		await waitFor(() => expect(screen.getByLabelText("UAN")).toHaveValue("666666666666"));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(statutoryApi.saveStaffStatutory).toHaveBeenCalled());
		expect(vi.mocked(statutoryApi.saveStaffStatutory).mock.lastCall?.[0]).toBe(6);
	});

	describe("staff details form", () => {
		const detail: statutoryApi.StaffStatutory = {
			staffProfileId: 5, employeeCode: "EMP-1", campusId: null, staffName: "Asha Rao", pan: "******234F", uan: "123456789012", esiNumber: null,
			pfOptOut: false, taxRegime: "NEW", oldRegimeAnnualDeclared: null, exists: true,
		};

		async function openEdit() {
			grant("PAYROLL_VIEW", "PAYROLL_MANAGE", "HR_PAYROLL_VIEW");
			vi.mocked(statutoryApi.getStaffStatutory).mockResolvedValue(detail);
			vi.mocked(statutoryApi.saveStaffStatutory).mockClear();
			vi.mocked(statutoryApi.saveStaffStatutory).mockResolvedValue(detail);
			render(
				<MemoryRouter initialEntries={["/payroll/statutory"]}>
					<Routes>
						<Route path="/payroll/statutory" element={<StatutoryPanel />} />
						<Route path="/payroll/statutory/staff/:staffProfileId" element={<StaffStatutoryPage />} />
					</Routes>
				</MemoryRouter>,
			);
			fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
			await waitFor(() => expect(screen.getByLabelText("PAN")).toBeEnabled());
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(screen.getByRole("heading", { name: "Statutory details - Asha Rao" })).toBeInTheDocument();
		}

		it("sends null identifiers, and no clear flags, for fields the user did not touch", async () => {
			await openEdit();
			fireEvent.click(screen.getByRole("button", { name: "Save" }));
			await waitFor(() => expect(statutoryApi.saveStaffStatutory).toHaveBeenCalled());
			expect(vi.mocked(statutoryApi.saveStaffStatutory).mock.lastCall?.[1]).toMatchObject({
				pan: null, clearPan: false, uan: null, clearUan: false, esiNumber: null, clearEsiNumber: false,
			});
		});

		it("clears an identifier explicitly only when the user empties it", async () => {
			await openEdit();
			await waitFor(() => expect(screen.getByLabelText("UAN")).toHaveValue("123456789012"));
			fireEvent.change(screen.getByLabelText("UAN"), { target: { value: "" } });
			fireEvent.click(screen.getByRole("button", { name: "Save" }));
			await waitFor(() => expect(statutoryApi.saveStaffStatutory).toHaveBeenCalled());
			expect(vi.mocked(statutoryApi.saveStaffStatutory).mock.lastCall?.[1]).toMatchObject({
				pan: null, clearPan: false, uan: null, clearUan: true,
			});
		});
	});
});
