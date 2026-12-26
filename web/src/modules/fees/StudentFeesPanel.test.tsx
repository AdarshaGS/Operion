import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({ payments: [] as unknown[], refunds: [] as unknown[], codes: [] as string[] }));
vi.mock("../../auth/Can", () => ({ Can: ({ children }: { children: ReactNode }) => children }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ hasAnyPermission: (codes: string[]) => codes.some((c) => data.codes.includes(c)) }) }));
vi.mock("../../api/feeAssignments", () => ({ assignFee: vi.fn(), listFeeAssignments: () => Promise.resolve([]) }));
vi.mock("../../api/feeApprovers", () => ({ listFeeApprovers: () => Promise.resolve([{ userId: 8, name: "Principal" }]) }));
vi.mock("../../api/feeCategories", () => ({ listFeeCategories: () => Promise.resolve([]) }));
vi.mock("../../api/feeStructureGroups", () => ({ listFeeStructureGroups: () => Promise.resolve([]) }));
vi.mock("../../api/feeStructures", () => ({ listFeeStructures: () => Promise.resolve([]) }));
vi.mock("../../api/invoices", () => ({
	generateInvoice: vi.fn(),
	listInvoices: () => Promise.resolve([{ id: 1, invoiceNumber: "INV-1", totalAmount: 100, amountPaid: 0, outstanding: 100, dueDate: "2026-12-31", status: "ISSUED" }]),
}));
vi.mock("../../api/payments", () => ({
	bouncePayment: vi.fn(),
	cancelPayment: vi.fn(),
	downloadReceipt: vi.fn(),
	listPayments: () => Promise.resolve(data.payments),
}));

vi.mock("../../api/refunds", () => ({ recordRefund: vi.fn(), listRefunds: () => Promise.resolve(data.refunds) }));

import { bouncePayment, cancelPayment } from "../../api/payments";
import { recordRefund } from "../../api/refunds";
import { StudentFeesPanel } from "./StudentFeesPanel";

const onRecordPayment = vi.fn();
const headings = () => screen.getAllByRole("heading").map((h) => h.textContent).filter((t) => ["Invoices", "Fee assignments", "Payment history"].includes(t ?? ""));

describe("StudentFeesPanel", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		data.payments = [];
		data.refunds = [];
		data.codes = ["FEE_COLLECT", "FEE_REFUND_APPROVE", "FEE_PAYMENT_CANCEL", "FEE_ADJUSTMENT_MANAGE", "FEE_WAIVER_APPROVE"];
	});

	it("puts invoices first, hides payment history without payments, and hands Record payment to the page", async () => {
		render(<StudentFeesPanel studentEnrollmentId={3} academicYearId={5} schoolClassId={7} onRecordPayment={onRecordPayment} />);
		await screen.findByText("INV-1");
		expect(headings()).toEqual(["Invoices", "Fee assignments"]);
		fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
		expect(onRecordPayment).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("shows payment history last once there is a payment", async () => {
		data.payments = [{ id: 4, receiptNumber: "RCT-4", paymentDate: "2026-12-01", paymentMethod: "CASH", paymentReference: null, amount: 50, status: "CLEARED" }];
		render(<StudentFeesPanel studentEnrollmentId={3} academicYearId={5} schoolClassId={7} onRecordPayment={onRecordPayment} />);
		await screen.findByText("RCT-4");
		expect(headings()).toEqual(["Invoices", "Fee assignments", "Payment history"]);
	});

	const payment = (id: number, paymentMethod: string, status = "CLEARED") => ({
		id, receiptNumber: `RCT-${id}`, paymentDate: "2026-12-01", paymentMethod, paymentReference: null, amount: 50, status,
	});
	async function show() {
		render(<StudentFeesPanel studentEnrollmentId={3} academicYearId={5} schoolClassId={7} onRecordPayment={onRecordPayment} />);
		await screen.findByText("INV-1");
	}
	async function openPaymentMenu() {
		await show();
		fireEvent.click(await screen.findByRole("button", { name: "Payment actions" }));
	}
	const paymentOptions = () => {
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Payment/ }));
		return screen.getAllByRole("option").map((o) => o.textContent);
	};

	it("keeps Adjust and Waive in the invoice's menu", async () => {
		await show();
		expect(screen.queryByRole("button", { name: "Adjust" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Actions for INV-1" }));
		expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Adjust", "Waive"]);
		fireEvent.click(screen.getByRole("menuitem", { name: "Waive" }));
		expect(await screen.findByText("Waive invoice INV-1")).toBeInTheDocument();
	});

	it("has only Receipt on every payment row, whatever its status", async () => {
		data.payments = [payment(4, "CASH", "CANCELLED"), payment(5, "CASH")];
		await show();
		for (const receipt of ["RCT-4", "RCT-5"]) {
			const row = (await screen.findByText(receipt)).closest("tr")!;
			expect(within(row).getAllByRole("button").map((b) => b.textContent)).toEqual(["Receipt"]);
		}
	});

	it("cancels the payment picked in the dialog, offering only cleared ones", async () => {
		data.payments = [payment(4, "CASH", "CANCELLED"), payment(5, "CASH"), payment(6, "UPI")];
		vi.mocked(cancelPayment).mockResolvedValue({} as never);
		await openPaymentMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: /^Cancel payment/ }));
		expect(await screen.findByText("Cancel a payment")).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Wrong student" } });
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Approved by/ }));
		fireEvent.click(await screen.findByRole("option", { name: "Principal" }));
		expect(screen.getByRole("button", { name: "Cancel payment" })).toBeDisabled();
		expect(paymentOptions()).toEqual(["RCT-5 · 2026-12-01 · Cash · ₹50", "RCT-6 · 2026-12-01 · UPI · ₹50"]);
		fireEvent.click(screen.getByRole("option", { name: /RCT-6/ }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel payment" }));
		await waitFor(() => expect(cancelPayment).toHaveBeenCalledWith(6, "Wrong student", 8));
	});

	it("refunds the payment picked in the dialog", async () => {
		data.payments = [payment(5, "CASH")];
		vi.mocked(recordRefund).mockResolvedValue({} as never);
		await openPaymentMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: /^Refund/ }));
		await screen.findByText("Refund a payment");
		paymentOptions();
		fireEvent.click(screen.getByRole("option", { name: /RCT-5/ }));
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Invoice/ }));
		fireEvent.click(await screen.findByRole("option", { name: /INV-1/ }));
		fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "20" } });
		fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Overcharged" } });
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Approved by/ }));
		fireEvent.click(await screen.findByRole("option", { name: "Principal" }));
		expect(screen.getByRole("button", { name: "Refund" })).toBeDisabled();
		fireEvent.click(screen.getByRole("radio", { name: /^No/ }));
		fireEvent.click(screen.getByRole("button", { name: "Refund" }));
		await waitFor(() => expect(recordRefund).toHaveBeenCalledWith(expect.objectContaining({ paymentId: 5, invoiceId: 1, amount: 20, approvedBy: 8, stillOwed: false })));
	});

	it("shows refunds under their payment, and offers no correction once it is all refunded", async () => {
		data.payments = [payment(5, "CASH"), payment(6, "CASH")];
		const refund = (id: number, paymentId: number, amount: number) => ({ id, paymentId, invoiceId: 1, amount, reason: `Reason ${id}`, refundDate: "2026-12-02" });
		data.refunds = [refund(1, 5, 20), refund(2, 6, 30), refund(3, 6, 20)];
		await openPaymentMenu();
		const row = (text: string) => screen.getByText(text).closest("tr")!;
		expect(row("RCT-5")).toHaveTextContent("Partly refunded");
		expect(row("RCT-5").nextElementSibling).toHaveTextContent("Refund2026-12-02Reason 1−₹20");
		expect(within(row("RCT-6")).getByText("Refunded")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: /^Refund/ }));
		await screen.findByText("Refund a payment");
		expect(paymentOptions()).toEqual([expect.stringMatching(/^RCT-5/)]);
	});

	it("marks bounced only after a cheque or bank transfer is picked and confirmed", async () => {
		data.payments = [payment(5, "CASH"), payment(6, "CHEQUE")];
		vi.mocked(bouncePayment).mockResolvedValue({} as never);
		await openPaymentMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: /^Mark bounced/ }));
		await screen.findByText("Mark a payment bounced");
		expect(paymentOptions()).toEqual(["RCT-6 · 2026-12-01 · Cheque · ₹50"]);
		fireEvent.click(screen.getByRole("option", { name: /RCT-6/ }));
		expect(bouncePayment).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Mark bounced" }));
		await waitFor(() => expect(bouncePayment).toHaveBeenCalledWith(6));
	});

	it("shows only the corrections the user may make, and no menu without any", async () => {
		data.payments = [payment(5, "CASH")];
		data.codes = ["FEE_REFUND_APPROVE"];
		await openPaymentMenu();
		expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([expect.stringMatching(/^Refund/)]);
		cleanup();
		data.codes = [];
		await show();
		await screen.findByText("RCT-5");
		expect(screen.queryByRole("button", { name: "Payment actions" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Actions for INV-1" })).not.toBeInTheDocument();
	});
});
