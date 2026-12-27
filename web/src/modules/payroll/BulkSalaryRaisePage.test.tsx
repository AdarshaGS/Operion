import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as payrollApi from "../../api/payroll";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { BulkSalaryRaisePage } from "./BulkSalaryRaisePage";

vi.mock("../../api/payroll", () => ({
	listSalaryRaiseCandidates: vi.fn(),
	bulkRaiseSalaries: vi.fn(),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const staff: payrollApi.SalaryRaiseCandidate[] = [
	{ staffProfileId: 1, name: "Asha Nair", employeeCode: "E1", designation: "Teacher", currentBasic: 20000, currentEffectiveFrom: "2025-04-01", blockedReason: null },
	{ staffProfileId: 2, name: "Bala Iyer", employeeCode: "E2", designation: "Clerk", currentBasic: 15000, currentEffectiveFrom: "2025-04-01", blockedReason: null },
	{ staffProfileId: 3, name: "Chitra Rao", employeeCode: "E3", designation: "Teacher", currentBasic: null, currentEffectiveFrom: null, blockedReason: "No salary structure" },
];

function show() {
	render(<SuccessStampProvider><MemoryRouter><BulkSalaryRaisePage /></MemoryRouter></SuccessStampProvider>);
}
const tick = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}` }) as HTMLInputElement;
const basic = (name: string) => screen.getByLabelText(`New basic for ${name}`) as HTMLInputElement;
/** The popover hides the page behind it from roles, so each use opens it, acts and closes it again. */
async function inFilters(act: () => void | Promise<void>) {
	fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
	const popover = await screen.findByRole("dialog", { name: "Filters" });
	await act();
	fireEvent.keyDown(popover, { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument());
}
const setDate = () => inFilters(() => { fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } }); });
const ready = () => screen.findByRole("table", { name: "Staff to raise" });

beforeEach(() => {
	vi.restoreAllMocks();
	vi.clearAllMocks();
	setSelectedCampusId(null);
	grant("PAYROLL_MANAGE");
	vi.mocked(payrollApi.listSalaryRaiseCandidates).mockResolvedValue(staff);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	setSelectedCampusId(null);
});

describe("BulkSalaryRaisePage", () => {
	it("does not load anything without PAYROLL_MANAGE", () => {
		grant("PAYROLL_VIEW");
		show();
		expect(screen.getByText(/don't have permission/)).toBeInTheDocument();
		expect(payrollApi.listSalaryRaiseCandidates).not.toHaveBeenCalled();
	});

	it("lists blocked people without a way to tick them, and nobody ticked at the start", async () => {
		show();
		await ready();
		expect(tick("Chitra Rao").disabled).toBe(true);
		expect(screen.getByText("No salary structure")).toBeInTheDocument();
		expect(tick("Asha Nair").checked).toBe(false);
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
	});

	it("filters by designation and drops ticks of people no longer listed", async () => {
		show();
		await ready();
		fireEvent.click(tick("Asha Nair"));
		fireEvent.click(tick("Bala Iyer"));
		await inFilters(async () => {
			fireEvent.mouseDown(screen.getByLabelText("Designation"));
			fireEvent.click(await screen.findByRole("option", { name: "Clerk" }));
			await waitFor(() => expect(screen.queryByRole("option")).not.toBeInTheDocument());
		});
		expect(screen.getByRole("button", { name: "Filters, 1 active" })).toBeInTheDocument();
		expect(screen.queryByText("Asha Nair")).not.toBeInTheDocument();
		expect(screen.getByText("1 selected")).toBeInTheDocument();
	});

	it("applies the common value to ticked rows only and keeps a hand edit through untick and tick", async () => {
		show();
		await ready();
		fireEvent.click(tick("Asha Nair"));
		await inFilters(() => {
			fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "10" } });
			fireEvent.click(screen.getByRole("button", { name: "Apply to ticked" }));
		});
		expect(basic("Asha Nair").value).toBe("22000");
		expect(basic("Bala Iyer").value).toBe("");
		fireEvent.change(basic("Asha Nair"), { target: { value: "23456.78" } });
		fireEvent.click(tick("Asha Nair"));
		fireEvent.click(tick("Asha Nair"));
		expect(basic("Asha Nair").value).toBe("23456.78");
	});

	it("shows problems before sending, then confirms and sends once with the loaded basics", async () => {
		vi.mocked(payrollApi.bulkRaiseSalaries).mockResolvedValue({ applied: 1 });
		show();
		await ready();
		fireEvent.click(tick("Asha Nair"));
		expect(screen.getByText(/Set the effective from date/)).toBeInTheDocument();
		await setDate();
		expect(screen.queryByText(/Set the effective from date/)).not.toBeInTheDocument();
		fireEvent.change(basic("Asha Nair"), { target: { value: "20000" } });
		expect(screen.getByText("Must be higher than the current basic")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
		fireEvent.change(basic("Asha Nair"), { target: { value: "21000" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		const dialog = within(await screen.findByRole("dialog"));
		expect(payrollApi.bulkRaiseSalaries).not.toHaveBeenCalled();
		expect(dialog.getByText("1,000.00")).toBeInTheDocument();
		const confirm = dialog.getByRole("button", { name: "Confirm raise" });
		fireEvent.click(confirm);
		fireEvent.click(confirm);
		expect(await screen.findByText("Salary raise done")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(payrollApi.bulkRaiseSalaries).toHaveBeenCalledTimes(1);
		expect(payrollApi.bulkRaiseSalaries).toHaveBeenCalledWith({
			effectiveFrom: "2027-04-01", payArrears: false, raises: [{ staffProfileId: 1, currentBasic: 20000, newBasic: 21000 }],
		});
		await waitFor(() => expect(payrollApi.listSalaryRaiseCandidates).toHaveBeenCalledTimes(2));
	});

	it("keeps what was typed and shows the whole message with line breaks on a server error", async () => {
		const { ApiError } = await import("../../api/client");
		vi.mocked(payrollApi.bulkRaiseSalaries).mockRejectedValue(new ApiError(400, "Asha Nair: changed\nand 2 more"));
		show();
		await ready();
		fireEvent.click(tick("Asha Nair"));
		await setDate();
		fireEvent.change(basic("Asha Nair"), { target: { value: "21000" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm raise" }));
		const alert = await screen.findByText(/Asha Nair: changed/);
		expect(alert.textContent).toBe("Asha Nair: changed\nand 2 more");
		expect(alert.closest(".MuiAlert-root")).toHaveStyle({ whiteSpace: "pre-line" });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(basic("Asha Nair").value).toBe("21000");
		expect(tick("Asha Nair").checked).toBe(true);
	});

	it("asks for the selected campus and drops ticks when it changes", async () => {
		setSelectedCampusId(4);
		show();
		await ready();
		expect(payrollApi.listSalaryRaiseCandidates).toHaveBeenLastCalledWith(4);
		fireEvent.click(tick("Asha Nair"));
		act(() => setSelectedCampusId(null));
		await waitFor(() => expect(payrollApi.listSalaryRaiseCandidates).toHaveBeenLastCalledWith(null));
		await ready();
		expect(tick("Asha Nair").checked).toBe(false);
	});

	it("ignores a common value that is not a plain number, and closes the confirmation when the campus changes", async () => {
		show();
		await ready();
		fireEvent.click(tick("Asha Nair"));
		fireEvent.change(basic("Asha Nair"), { target: { value: "22000" } });
		await inFilters(() => {
			fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "-5" } });
			expect(screen.getByRole("button", { name: "Apply to ticked" })).toBeDisabled();
		});
		await setDate();
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		await screen.findByRole("dialog", { name: "Confirm salary raise" });
		act(() => setSelectedCampusId(7));
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm salary raise" })).not.toBeInTheDocument());
		expect(payrollApi.bulkRaiseSalaries).not.toHaveBeenCalled();
	});
});
