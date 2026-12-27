import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as performanceApi from "../../api/performance";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { RaiseSalariesDialog } from "./RaiseSalariesDialog";

vi.mock("../../api/performance", () => ({
	listAppraisalRaiseCandidates: vi.fn(),
	applyAppraisalRaises: vi.fn(),
}));

const person = (over: Partial<performanceApi.RaiseCandidate>): performanceApi.RaiseCandidate => ({
	personId: 1, name: "Asha Nair", employeeCode: "E1", designation: "Teacher", groupName: "Teachers", managerRating: 4, eligible: true, reasons: [],
	blockedReason: null, callerIsOwner: false, raisePercent: 10, currentBasic: 20000, currentEffectiveFrom: "2025-04-01", applied: null, ...over,
});

const list = (candidates: performanceApi.RaiseCandidate[], callerIsOwner = false): performanceApi.RaiseCandidates => ({ closed: true, callerIsOwner, candidates });

function open(onRaised = vi.fn()) {
	render(<SuccessStampProvider><RaiseSalariesDialog cycleId={3} onClose={vi.fn()} onRaised={onRaised} /></SuccessStampProvider>);
	return onRaised;
}

const basicInput = (name: string) => screen.getByLabelText(`New basic for ${name}`) as HTMLInputElement;
const tick = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}` }) as HTMLInputElement;

beforeEach(() => {
	vi.clearAllMocks();
	setSelectedCampusId(null);
	vi.mocked(performanceApi.listAppraisalRaiseCandidates).mockResolvedValue(list([
		person({ personId: 1, name: "Asha Nair" }),
		person({ personId: 2, name: "Bala Iyer", currentBasic: 30000, raisePercent: 5 }),
		person({ personId: 3, name: "Chitra Rao", blockedReason: "No salary structure", currentBasic: null, currentEffectiveFrom: null }),
		person({ personId: 4, name: "Devi Shah", applied: { oldBasic: 10000, newBasic: 11000, effectiveFrom: "2026-04-01", appliedAt: "2026-12-01T00:00:00Z", overrideReason: null } }),
		person({ personId: 5, name: "Esha Pillai", eligible: false, reasons: ["No manager rating"] }),
	]));
});
afterEach(() => setSelectedCampusId(null));

describe("RaiseSalariesDialog", () => {
	it("ticks eligible, unblocked, not yet raised people, prefilled from each group's raise percent", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		expect(tick("Asha Nair").checked).toBe(true);
		expect(basicInput("Asha Nair").value).toBe("22000");
		expect(basicInput("Bala Iyer").value).toBe("31500");
		expect(tick("Chitra Rao").disabled).toBe(true);
		expect(screen.getByText("No salary structure")).toBeInTheDocument();
		expect(tick("Devi Shah").disabled).toBe(true);
		expect(screen.getByText(/Raised: 10,000.00 → 11,000.00/)).toBeInTheDocument();
		expect(screen.queryByText("Esha Pillai")).not.toBeInTheDocument();
		expect(screen.queryByLabelText("Add someone not eligible")).not.toBeInTheDocument();
		expect(screen.getByText("Total monthly increase 3,500.00")).toBeInTheDocument();
	});

	it("starts Increase by empty when groups have different or no raise percent", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		expect((screen.getByLabelText("Percent") as HTMLInputElement).value).toBe("");
	});

	it("keeps a hand-edited value through untick and tick, and applies the common value to ticked rows only", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.change(basicInput("Asha Nair"), { target: { value: "25000" } });
		fireEvent.click(tick("Asha Nair"));
		fireEvent.click(tick("Asha Nair"));
		expect(basicInput("Asha Nair").value).toBe("25000");
		fireEvent.click(tick("Bala Iyer"));
		fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "20" } });
		fireEvent.click(screen.getByRole("button", { name: "Apply to ticked" }));
		expect(basicInput("Asha Nair").value).toBe("24000");
		expect(basicInput("Bala Iyer").value).toBe("31500");
	});

	it("shows row problems before anything is sent and blocks review", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } });
		fireEvent.change(basicInput("Asha Nair"), { target: { value: "19000" } });
		expect(screen.getByText("Must be higher than the current basic")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
		fireEvent.change(basicInput("Asha Nair"), { target: { value: "22000.123" } });
		expect(screen.getByText("At most 2 decimals")).toBeInTheDocument();
		fireEvent.change(basicInput("Asha Nair"), { target: { value: "22000" } });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2025-04-01" } });
		expect(screen.getAllByText(/Date must be after 2025-04-01/).length).toBeGreaterThan(0);
		expect(performanceApi.applyAppraisalRaises).not.toHaveBeenCalled();
	});

	it("sends only after the confirm step, only ticked rows with the loaded basic, once on a double click, then reloads", async () => {
		vi.mocked(performanceApi.applyAppraisalRaises).mockResolvedValue({ applied: 1 });
		const onRaised = open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.click(tick("Bala Iyer"));
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		const dialog = within(await screen.findByRole("dialog", { name: "Confirm salary raise" }));
		expect(performanceApi.applyAppraisalRaises).not.toHaveBeenCalled();
		expect(dialog.getByText("Total monthly basic increase")).toBeInTheDocument();
		expect(dialog.getByText("2,000.00")).toBeInTheDocument();
		expect(dialog.getByText("Not paid")).toBeInTheDocument();
		const confirm = dialog.getByRole("button", { name: "Confirm raise" });
		fireEvent.click(confirm);
		fireEvent.click(confirm);
		await waitFor(() => expect(onRaised).toHaveBeenCalled());
		expect(performanceApi.applyAppraisalRaises).toHaveBeenCalledTimes(1);
		expect(performanceApi.applyAppraisalRaises).toHaveBeenCalledWith({
			cycleId: 3, effectiveFrom: "2027-04-01", payArrears: false, raises: [{ personId: 1, currentBasic: 20000, newBasic: 22000 }],
		});
		await waitFor(() => expect(performanceApi.listAppraisalRaiseCandidates).toHaveBeenCalledTimes(2));
		// Only the animated tick says so; no message stays on the page.
		expect(screen.getByRole("status", { hidden: true })).toHaveTextContent("Salary raise done");
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("keeps everything typed and shows the full message when the server refuses", async () => {
		const { ApiError } = await import("../../api/client");
		vi.mocked(performanceApi.applyAppraisalRaises).mockRejectedValue(new ApiError(400, "Asha Nair: salary changed\nBala Iyer: no structure"));
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.change(basicInput("Asha Nair"), { target: { value: "23000" } });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Confirm salary raise" })).getByRole("button", { name: "Confirm raise" }));
		const alert = await screen.findByText(/Asha Nair: salary changed/);
		expect(alert.textContent).toBe("Asha Nair: salary changed\nBala Iyer: no structure");
		expect(alert.closest(".MuiAlert-root")).toHaveStyle({ whiteSpace: "pre-line" });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(basicInput("Asha Nair").value).toBe("23000");
		expect(performanceApi.listAppraisalRaiseCandidates).toHaveBeenCalledTimes(1);
	});

	it("lets the Owner add someone not eligible, with a required reason", async () => {
		vi.mocked(performanceApi.listAppraisalRaiseCandidates).mockResolvedValue(list([
			person({ personId: 1, name: "Asha Nair" }),
			person({ personId: 5, name: "Esha Pillai", eligible: false, reasons: ["No manager rating"], callerIsOwner: true }),
		], true));
		vi.mocked(performanceApi.applyAppraisalRaises).mockResolvedValue({ applied: 2 });
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.mouseDown(screen.getByLabelText("Add someone not eligible"));
		fireEvent.click(await screen.findByRole("option", { name: /Esha Pillai/ }));
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } });
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/Reason for Esha Pillai/), { target: { value: " Extra duties " } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		fireEvent.click(within(await screen.findByRole("dialog", { name: "Confirm salary raise" })).getByRole("button", { name: "Confirm raise" }));
		await waitFor(() => expect(performanceApi.applyAppraisalRaises).toHaveBeenCalled());
		expect(vi.mocked(performanceApi.applyAppraisalRaises).mock.calls[0][0].raises).toEqual([
			{ personId: 1, currentBasic: 20000, newBasic: 22000 },
			{ personId: 5, currentBasic: 20000, newBasic: 22000, overrideReason: "Extra duties" },
		]);
	});

	it("asks for the selected campus and drops ticks when the campus changes", async () => {
		setSelectedCampusId(7);
		open();
		await screen.findByRole("table", { name: "People to raise" });
		expect(performanceApi.listAppraisalRaiseCandidates).toHaveBeenLastCalledWith(3, 7);
		fireEvent.click(tick("Asha Nair"));
		expect(tick("Asha Nair").checked).toBe(false);
		vi.mocked(performanceApi.listAppraisalRaiseCandidates).mockResolvedValue(list([person({ personId: 1, name: "Asha Nair", raisePercent: null })]));
		act(() => setSelectedCampusId(8));
		await waitFor(() => expect(performanceApi.listAppraisalRaiseCandidates).toHaveBeenLastCalledWith(3, 8));
		await screen.findByRole("table", { name: "People to raise" });
		expect(tick("Asha Nair").checked).toBe(true);
		expect(basicInput("Asha Nair").value).toBe("");
	});

	it("ignores a common value that is not a plain number instead of emptying the ticked rows", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.change(screen.getByLabelText("Percent"), { target: { value: "-5" } });
		expect(screen.getByRole("button", { name: "Apply to ticked" })).toBeDisabled();
		expect(basicInput("Asha Nair").value).toBe("22000");
	});

	it("closes an open confirmation when the campus changes, so it cannot confirm a different list", async () => {
		open();
		await screen.findByRole("table", { name: "People to raise" });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2027-04-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		await screen.findByRole("dialog", { name: "Confirm salary raise" });
		act(() => setSelectedCampusId(7));
		await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm salary raise" })).not.toBeInTheDocument());
		expect(performanceApi.applyAppraisalRaises).not.toHaveBeenCalled();
	});
});
