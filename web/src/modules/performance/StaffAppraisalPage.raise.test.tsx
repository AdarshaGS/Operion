import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as performanceApi from "../../api/performance";
import { AppraisalView } from "./AppraisalView";
import { StaffAppraisalPage } from "./StaffAppraisalPage";

vi.mock("../../api/performance", () => ({
	listCycles: vi.fn(),
	getAppraisal: vi.fn(),
	getAppraisalRaise: vi.fn(),
	applyAppraisalRaises: vi.fn(),
	giveFeedback: vi.fn(),
	addGoal: vi.fn(),
	updateGoal: vi.fn(),
	closeCycle: vi.fn(),
	listCycleSummaries: vi.fn().mockResolvedValue([]),
}));

const cycle = { id: 3, name: "Appraisal 2026", startDate: "2026-01-01", endDate: "2026-03-31", status: "CLOSED" as const };

function appraisalWith(staff: Record<string, unknown> = {}, status: "OPEN" | "CLOSED" = "CLOSED") {
	return {
		cycle: { ...cycle, status },
		scorecard: { from: "2026-01-01", to: "2026-03-31", groups: [], teachers: [] },
		feedback: [],
		goals: [],
		staff: {
			name: "Asha Nair", employeeCode: "EMP-1", designation: "Teacher", department: "Science",
			presencePercent: null, presenceSample: 0, presenceTarget: null, reviewStatus: "FINALIZED", managerRating: 4,
			groupName: "All staff", eligible: false, reasons: [], canRateAsManager: false, reportingManagerName: "Ravi Menon", staffProfileId: 5, acknowledgedAt: null, ...staff,
		},
	} as unknown as Awaited<ReturnType<typeof performanceApi.getAppraisal>>;
}

const eligible = {
	personId: 9, name: "Asha Nair", employeeCode: "EMP-1", designation: "Teacher", groupName: "All staff", managerRating: 4, eligible: true, reasons: [],
	blockedReason: null, callerIsOwner: false, raisePercent: null, currentBasic: 20000, currentEffectiveFrom: "2025-04-01", applied: null,
} as performanceApi.RaiseCandidate;

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderPage() {
	render(
		<MemoryRouter initialEntries={["/performance/staff/9?cycle=3"]}>
			<Routes><Route path="/performance/staff/:personId" element={<StaffAppraisalPage />} /></Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.clearAllMocks();
	vi.mocked(performanceApi.listCycles).mockResolvedValue([cycle]);
	vi.mocked(performanceApi.getAppraisal).mockResolvedValue(appraisalWith());
	vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue(eligible);
});
afterEach(() => vi.restoreAllMocks());

describe("manager rating option", () => {
	it("is hidden for someone who may not give it, with a note naming the reporting manager", async () => {
		grant("KPI_VIEW", "KPI_REVIEW");
		vi.mocked(performanceApi.getAppraisal).mockResolvedValue(appraisalWith({}, "OPEN"));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Add review" }));
		expect(await screen.findByText("Rating as Peer")).toBeInTheDocument();
		expect(screen.queryByLabelText("Rating as")).not.toBeInTheDocument();
		expect(screen.getAllByText(/Ravi Menon/).length).toBeGreaterThan(0);
	});

	it("says only the owner can when no reporting manager is set", async () => {
		grant("KPI_VIEW", "KPI_REVIEW");
		vi.mocked(performanceApi.getAppraisal).mockResolvedValue(appraisalWith({ reportingManagerName: null }, "OPEN"));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Add review" }));
		expect((await screen.findAllByText(/only the school owner can give the manager rating/)).length).toBeGreaterThan(0);
	});

	it("is offered to someone who may give it", async () => {
		grant("KPI_VIEW", "KPI_REVIEW");
		vi.mocked(performanceApi.getAppraisal).mockResolvedValue(appraisalWith({ canRateAsManager: true }, "OPEN"));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Add review" }));
		expect(await screen.findByLabelText("Rating as")).toBeInTheDocument();
	});
});

describe("salary raise card", () => {
	it("is hidden and never calls the API without PAYROLL_MANAGE", async () => {
		grant("KPI_VIEW");
		renderPage();
		await screen.findByText("Review workflow");
		expect(screen.queryByText("Salary raise")).not.toBeInTheDocument();
		expect(performanceApi.getAppraisalRaise).not.toHaveBeenCalled();
	});

	it("shows the blocked reason and no form", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue({ ...eligible, blockedReason: "This person has no salary structure." });
		renderPage();
		expect(await screen.findByText("This person has no salary structure.")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Review raise" })).not.toBeInTheDocument();
	});

	it("tells someone who is not the owner why a not eligible person cannot be raised, with no form", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue({ ...eligible, eligible: false, reasons: ["Score 72.0%, needs 80%"] });
		renderPage();
		expect(await screen.findByText("Score 72.0%, needs 80%")).toBeInTheDocument();
		expect(screen.getByText(/Only the school owner can give a raise to someone who is not eligible/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Review raise" })).not.toBeInTheDocument();
	});

	it("asks the owner for a reason when the person is not eligible and sends it with the raise", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue({ ...eligible, eligible: false, callerIsOwner: true, reasons: ["No manager rating"] });
		vi.mocked(performanceApi.applyAppraisalRaises).mockResolvedValue({ applied: 1 });
		renderPage();
		fireEvent.change(await screen.findByLabelText("New basic salary"), { target: { value: "22000" } });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2099-04-01" } });
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/Reason for the raise/), { target: { value: "  Covered two classes  " } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		const confirm = await screen.findByRole("dialog");
		expect(within(confirm).getByText(/20,000.*→.*22,000/)).toBeInTheDocument();
		fireEvent.click(within(confirm).getByRole("button", { name: "Confirm raise" }));
		await waitFor(() => expect(performanceApi.applyAppraisalRaises).toHaveBeenCalledWith({
			cycleId: 3, effectiveFrom: "2099-04-01", payArrears: false,
			raises: [{ personId: 9, currentBasic: 20000, newBasic: 22000, overrideReason: "Covered two classes" }],
		}));
	});

	it("prefills from the group's raise percent", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue({ ...eligible, raisePercent: 7.5 });
		renderPage();
		expect(((await screen.findByLabelText("Raise (%)")) as HTMLInputElement).value).toBe("7.5");
		expect((screen.getByLabelText("New basic salary") as HTMLInputElement).value).toBe("21500");
	});

	it("starts empty when the group has no raise percent, and shows a date problem before sending", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		renderPage();
		expect((await screen.findByLabelText("Raise (%)") as HTMLInputElement).value).toBe("");
		fireEvent.change(screen.getByLabelText("New basic salary"), { target: { value: "22000" } });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2025-04-01" } });
		expect(screen.getByText(/Date must be after 2025-04-01/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Review raise" })).toBeDisabled();
	});

	it("keeps percent and basic in step and posts only after confirm", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.applyAppraisalRaises).mockResolvedValue({ applied: 1 });
		renderPage();
		const pct = await screen.findByLabelText("Raise (%)");
		const basic = screen.getByLabelText("New basic salary") as HTMLInputElement;
		const date = screen.getByLabelText("Effective from") as HTMLInputElement;
		expect(date.value).toBe("");
		fireEvent.change(pct, { target: { value: "10" } });
		expect(basic.value).toBe("22000");
		fireEvent.change(basic, { target: { value: "23000" } });
		expect((pct as HTMLInputElement).value).toBe("15");
		fireEvent.change(basic, { target: { value: "22000" } });
		expect(screen.queryByLabelText("Pay arrears")).not.toBeInTheDocument();
		fireEvent.change(date, { target: { value: "2099-04-01" } });
		vi.mocked(performanceApi.getAppraisalRaise).mockResolvedValue({
			...eligible, applied: { oldBasic: 20000, newBasic: 22000, effectiveFrom: "2099-04-01", appliedAt: "2026-12-27T10:00:00Z", overrideReason: null },
		});
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		const dialog = await screen.findByRole("dialog");
		expect(performanceApi.applyAppraisalRaises).not.toHaveBeenCalled();
		const confirmButton = within(dialog).getByRole("button", { name: "Confirm raise" });
		fireEvent.click(confirmButton);
		fireEvent.click(confirmButton);
		await waitFor(() => expect(performanceApi.applyAppraisalRaises).toHaveBeenCalledTimes(1));
		expect(performanceApi.applyAppraisalRaises).toHaveBeenCalledWith({
			cycleId: 3, effectiveFrom: "2099-04-01", payArrears: false, raises: [{ personId: 9, currentBasic: 20000, newBasic: 22000 }],
		});
		expect(await screen.findByText("Applied on")).toBeInTheDocument();
		expect(screen.getByText("Salary raise done")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Review raise" })).not.toBeInTheDocument();
	});

	it("keeps what was typed and shows the whole server message when saving fails", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		const { ApiError } = await import("../../api/client");
		vi.mocked(performanceApi.applyAppraisalRaises).mockRejectedValue(new ApiError(400, "Asha Nair: The salary changed since this list was loaded"));
		renderPage();
		fireEvent.change(await screen.findByLabelText("New basic salary"), { target: { value: "22000" } });
		fireEvent.change(screen.getByLabelText("Effective from"), { target: { value: "2099-04-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Review raise" }));
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirm raise" }));
		expect(await screen.findByText(/The salary changed since this list was loaded/)).toBeInTheDocument();
		expect((screen.getByLabelText("New basic salary") as HTMLInputElement).value).toBe("22000");
		expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm raise" })).toBeEnabled();
	});

	it("offers Retry when the raise could not be loaded", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		vi.mocked(performanceApi.getAppraisalRaise).mockRejectedValueOnce(new Error("down"));
		renderPage();
		expect(await screen.findByText("The salary raise could not be loaded")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByRole("button", { name: "Review raise" })).toBeInTheDocument();
		expect(screen.queryByText("The salary raise could not be loaded")).not.toBeInTheDocument();
	});

	it("offers Pay arrears for a past date", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		renderPage();
		fireEvent.change(await screen.findByLabelText("Effective from"), { target: { value: "2020-01-01" } });
		expect(screen.getByLabelText("Pay arrears")).toBeInTheDocument();
	});

	it("is hidden when the Payroll module is off", async () => {
		grant("KPI_VIEW", "PAYROLL_MANAGE");
		const { ApiError } = await import("../../api/client");
		vi.mocked(performanceApi.getAppraisalRaise).mockRejectedValue(new ApiError(403, "Module off"));
		renderPage();
		await screen.findByText("Review workflow");
		await waitFor(() => expect(performanceApi.getAppraisalRaise).toHaveBeenCalled());
		await waitFor(() => expect(screen.queryByText("Salary raise")).not.toBeInTheDocument());
	});
});

describe("acknowledgement", () => {
	const base = { appraisal: appraisalWith(), sources: [], canRate: true, canAddGoal: true, canMarkGoals: false, onRate: vi.fn(), onAddGoal: vi.fn(), onMarkGoal: vi.fn() };

	it("lets the person confirm a closed result", () => {
		const onAcknowledge = vi.fn().mockResolvedValue(undefined);
		render(<AppraisalView {...base} acknowledgedAt={null} onAcknowledge={onAcknowledge} />);
		fireEvent.click(screen.getByRole("button", { name: "I have seen my result" }));
		expect(onAcknowledge).toHaveBeenCalledTimes(1);
	});

	it("shows the date once acknowledged", () => {
		render(<AppraisalView {...base} acknowledgedAt="2026-12-20T10:00:00Z" onAcknowledge={vi.fn()} />);
		expect(screen.queryByRole("button", { name: "I have seen my result" })).not.toBeInTheDocument();
		expect(screen.getByText(/You saw this result on/)).toBeInTheDocument();
	});
});
