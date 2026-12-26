import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ can: true }));
vi.mock("../../auth/useCan", () => ({ useCan: () => held.can }));
vi.mock("../../api/feeOverview", () => ({ getFeeOverview: vi.fn() }));
vi.mock("../../api/invoices", () => ({ listInvoices: vi.fn() }));
vi.mock("../../api/payments", () => ({ recordPayment: vi.fn() }));

import { ApiError } from "../../api/client";
import { getFeeOverview } from "../../api/feeOverview";
import { listInvoices } from "../../api/invoices";
import { recordPayment } from "../../api/payments";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { BulkCollectPage } from "./BulkCollectPage";

const student = (id: number, studentName: string) => ({ studentEnrollmentId: id, academicYearId: 5, studentName, classLabel: "Grade 1" });
const invoice = (id: number, outstanding: number) => ({ id, outstanding, dueDate: "2026-12-31" });
const save = () => screen.getByRole("button", { name: "Record payments" });

function Ledger() {
	const { pathname, search } = useLocation();
	return <div>{`ledger ${pathname}${search}`}</div>;
}

function renderPage(search = "?year=5&students=1,2,3") {
	render(
		<SuccessStampProvider>
			<MemoryRouter initialEntries={[{ pathname: "/fees/collect-bulk", search, state: { backTo: "/fees?page=2" } }]}>
				<Routes>
					<Route path="/fees/collect-bulk" element={<BulkCollectPage />} />
					<Route path="/fees" element={<Ledger />} />
				</Routes>
			</MemoryRouter>
		</SuccessStampProvider>,
	);
}

describe("BulkCollectPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("scrollTo", vi.fn());
		held.can = true;
		vi.mocked(getFeeOverview).mockResolvedValue({ ledger: [student(1, "Asha"), student(2, "Ravi"), student(3, "Paid Up"), student(4, "Not Picked")] } as never);
		vi.mocked(listInvoices).mockImplementation((id) => Promise.resolve(({ 1: [invoice(11, 100), invoice(12, 50.5)], 2: [invoice(21, 200)], 3: [invoice(31, 0)] }[id] ?? []) as never));
		vi.mocked(recordPayment).mockImplementation((r) => Promise.resolve({ amount: r.amount, receiptNumber: `RCT-${r.allocations[0].invoiceId}` } as never));
	});

	it("records one payment per student for what each owes, then returns to the ledger", async () => {
		renderPage();
		expect(await screen.findByLabelText("Amount for Asha")).toHaveValue(150.5);
		expect(screen.getByText(/1 selected student has nothing to pay/)).toBeInTheDocument();
		expect(screen.queryByText("Not Picked")).not.toBeInTheDocument();
		expect(screen.getByText("2 students · ₹350.5")).toBeInTheDocument();
		fireEvent.click(save());
		expect(await screen.findByText("ledger /fees?page=2")).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("₹350.5 received");
		expect(recordPayment).toHaveBeenCalledTimes(2);
		expect(recordPayment).toHaveBeenNthCalledWith(1, expect.objectContaining({ amount: 150.5, allocations: [{ invoiceId: 11, amount: 100 }, { invoiceId: 12, amount: 50.5 }] }));
		expect(recordPayment).toHaveBeenNthCalledWith(2, expect.objectContaining({ amount: 200, allocations: [{ invoiceId: 21, amount: 200 }] }));
	});

	it("skips an unticked student and refuses more than is owed", async () => {
		renderPage();
		fireEvent.change(await screen.findByLabelText("Amount for Asha"), { target: { value: "151" } });
		expect(screen.getByText("Only ₹150.5 is owed")).toBeInTheDocument();
		expect(save()).toBeDisabled();
		fireEvent.click(screen.getByRole("checkbox", { name: "Collect from Asha" }));
		fireEvent.click(save());
		await screen.findByText(/^ledger/);
		expect(recordPayment).toHaveBeenCalledTimes(1);
		expect(recordPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 200 }));
	});

	it("keeps a failed student on the page and never charges the recorded one again", async () => {
		vi.mocked(recordPayment).mockResolvedValueOnce({ amount: 150.5, receiptNumber: "RCT-1" } as never).mockRejectedValueOnce(new ApiError(409, "Already paid elsewhere"));
		renderPage();
		await screen.findByLabelText("Amount for Asha");
		fireEvent.click(save());
		expect(await screen.findByText("Already paid elsewhere")).toBeInTheDocument();
		expect(await screen.findByText(/1 recorded, 1 not recorded/)).toBeInTheDocument();
		expect(screen.getByText("Paid · RCT-1")).toBeInTheDocument();
		expect(save()).toBeDisabled();
		fireEvent.click(screen.getByRole("checkbox", { name: "Collect from Ravi" }));
		fireEvent.click(save());
		await screen.findByText(/^ledger/);
		expect(vi.mocked(recordPayment).mock.calls.map(([r]) => r.amount)).toEqual([150.5, 200, 200]);
	});

	it("needs a cheque number and bank for each student", async () => {
		renderPage("?year=5&students=2");
		await screen.findByLabelText("Amount for Ravi");
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /^Method/ }));
		fireEvent.click(screen.getByRole("option", { name: "Cheque" }));
		expect(save()).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Cheque number for Ravi"), { target: { value: "001" } });
		fireEvent.change(screen.getByLabelText("Bank name for Ravi"), { target: { value: "SBI" } });
		fireEvent.click(save());
		await waitFor(() => expect(recordPayment).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: "CHEQUE", paymentReference: "001", paymentBankName: "SBI" })));
	});

	it("loads nothing without FEE_COLLECT, and returns to the ledger when the link names nobody", async () => {
		held.can = false;
		renderPage();
		expect(screen.getByText(/don't have permission/)).toBeInTheDocument();
		expect(getFeeOverview).not.toHaveBeenCalled();
		renderPage("?year=5&students=abc");
		expect(await screen.findByText("ledger /fees")).toBeInTheDocument();
	});
});
