import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ can: true, canAdjust: true }));
vi.mock("../../auth/useCan", () => ({ useCan: (code: string) => (code === "FEE_ADJUSTMENT_MANAGE" ? held.canAdjust : held.can) }));
vi.mock("../../api/feeOverview", () => ({ getFeeOverview: vi.fn() }));
vi.mock("../../api/feeApprovers", () => ({ listFeeApprovers: () => Promise.resolve([{ userId: 9, name: "Head" }]) }));
vi.mock("../../api/payments", () => ({ listHeldPayments: vi.fn(), cancelPayment: vi.fn() }));
vi.mock("../../api/refunds", () => ({ refundInFull: vi.fn() }));

import { ApiError } from "../../api/client";
import { getFeeOverview } from "../../api/feeOverview";
import { cancelPayment, listHeldPayments } from "../../api/payments";
import { refundInFull } from "../../api/refunds";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { BulkReversePage } from "./BulkReversePage";

const student = (id: number, studentName: string) => ({ studentEnrollmentId: id, academicYearId: 5, studentName, classLabel: "Grade 1" });
const payment = (paymentId: number, remaining: number, paymentRemaining = remaining) => ({
	paymentId, receiptNumber: `RCT-${paymentId}`, paymentDate: "2026-12-01", paymentMethod: "CASH", remaining, paymentRemaining, shared: paymentRemaining > remaining,
});

function Ledger() {
	const { pathname, search } = useLocation();
	return <div>{`ledger ${pathname}${search}`}</div>;
}

function renderPage(action: "refund" | "cancel") {
	render(
		<SuccessStampProvider>
			<MemoryRouter initialEntries={[{ pathname: "/bulk", search: "?year=5&students=1,2", state: { backTo: "/fees?page=2" } }]}>
				<Routes>
					<Route path="/bulk" element={<BulkReversePage action={action} />} />
					<Route path="/fees" element={<Ledger />} />
				</Routes>
			</MemoryRouter>
		</SuccessStampProvider>,
	);
}

async function fillReasonAndApprover() {
	fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Left school" } });
	fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Approved by/ }));
	fireEvent.click(await screen.findByRole("option", { name: "Head" }));
}

describe("BulkReversePage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("scrollTo", vi.fn());
		held.can = true;
		held.canAdjust = true;
		vi.mocked(getFeeOverview).mockResolvedValue({ ledger: [student(1, "Asha"), student(2, "Ravi"), student(3, "Not Picked")] } as never);
		// Payment 30 covered both Asha (100) and Ravi (200).
		vi.mocked(listHeldPayments).mockImplementation((id) => Promise.resolve(id === 1 ? [payment(10, 50), payment(30, 100, 300)] : [payment(30, 200, 300)]));
		vi.mocked(refundInFull).mockResolvedValue([]);
		vi.mocked(cancelPayment).mockResolvedValue({} as never);
	});

	it("refunds each student's part only after every answer is given and confirmed", async () => {
		renderPage("refund");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all payments" }));
		expect(screen.getByText("3 payments · ₹350")).toBeInTheDocument();
		await fillReasonAndApprover();
		const submit = screen.getByRole("button", { name: "Refund payments" });
		expect(submit).toBeDisabled();
		fireEvent.click(screen.getByRole("radio", { name: "No, reduce their invoices" }));
		fireEvent.click(submit);
		expect(refundInFull).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Yes, refund" }));
		expect(await screen.findByText("ledger /fees?page=2")).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("₹350 refunded");
		expect(vi.mocked(refundInFull).mock.calls.map(([r]) => [r.paymentId, r.studentEnrollmentId, r.expectedAmount])).toEqual([[10, 1, 50], [30, 1, 100], [30, 2, 200]]);
		expect(refundInFull).toHaveBeenCalledWith(expect.objectContaining({ reason: "Left school", approvedBy: 9, stillOwed: false }));
	});

	it("starts with nothing ticked, and cancels a payment shared by siblings once", async () => {
		renderPage("cancel");
		const shared = await screen.findByRole("checkbox", { name: "Cancel RCT-30 of Asha, Ravi" });
		expect(shared).not.toBeChecked();
		expect(screen.getByText("0 payments · ₹0")).toBeInTheDocument();
		expect(screen.getByText(/whose fees become unpaid too/)).toBeInTheDocument();
		fireEvent.click(shared);
		expect(screen.getByText("1 payment · ₹300")).toBeInTheDocument();
		await fillReasonAndApprover();
		fireEvent.click(screen.getByRole("button", { name: "Cancel payments" }));
		fireEvent.click(screen.getByRole("button", { name: "Yes, cancel" }));
		await screen.findByText(/^ledger/);
		expect(vi.mocked(cancelPayment).mock.calls).toEqual([[30, "Left school", 9]]);
	});

	it("keeps a failed payment on the page and does not repeat the finished one", async () => {
		vi.mocked(cancelPayment).mockResolvedValueOnce({} as never).mockRejectedValueOnce(new ApiError(400, "Only a cleared payment can be cancelled"));
		renderPage("cancel");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all payments" }));
		await fillReasonAndApprover();
		fireEvent.click(screen.getByRole("button", { name: "Cancel payments" }));
		fireEvent.click(screen.getByRole("button", { name: "Yes, cancel" }));
		expect(await screen.findByText("Only a cleared payment can be cancelled")).toBeInTheDocument();
		expect(await screen.findByText(/1 done, 1 not done/)).toBeInTheDocument();
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
		fireEvent.click(screen.getByRole("checkbox", { name: "Select all payments" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel payments" }));
		fireEvent.click(screen.getByRole("button", { name: "Yes, cancel" }));
		await screen.findByText(/^ledger/);
		expect(vi.mocked(cancelPayment).mock.calls.map(([id]) => id)).toEqual([10, 30, 30]);
	});

	it("offers reducing the invoices only with the permission to adjust them", async () => {
		held.canAdjust = false;
		renderPage("refund");
		expect(await screen.findByRole("radio", { name: "No, reduce their invoices" })).toBeDisabled();
		expect(screen.getByRole("radio", { name: "Yes, they will pay again" })).toBeEnabled();
	});

	it("loads nothing without the permission", () => {
		held.can = false;
		renderPage("refund");
		expect(screen.getByText(/don't have permission/)).toBeInTheDocument();
		expect(getFeeOverview).not.toHaveBeenCalled();
	});
});
