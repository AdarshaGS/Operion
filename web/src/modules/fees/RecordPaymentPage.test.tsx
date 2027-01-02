import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ can: true }));
vi.mock("../../auth/useCan", () => ({ useCan: () => held.can }));
vi.mock("../../api/invoices", () => ({ listInvoices: vi.fn() }));
vi.mock("../../api/payments", () => ({ recordPayment: vi.fn() }));
vi.mock("../../api/feeOverview", () => ({ getFeeOverview: vi.fn() }));

import { listInvoices } from "../../api/invoices";
import { recordPayment } from "../../api/payments";
import { SuccessStampProvider } from "../../components/SuccessStampProvider";
import { RecordPaymentPage } from "./RecordPaymentPage";

const invoice = (id: number, outstanding: number, dueDate: string) => ({ id, invoiceNumber: `INV-${id}`, outstanding, dueDate, feeCategoryName: id === 2 ? "Hostel Fee" : "Tuition Fee" });

function Collect() {
	const { search, state } = useLocation();
	return <div>{`collect ${search} ${JSON.stringify(state)}`}</div>;
}

function renderPage() {
	render(
		<SuccessStampProvider><MemoryRouter initialEntries={[{ pathname: "/fees/pay", search: "?enrollment=3&year=5&class=7", state: { studentLabel: "Asha · Grade 1", backTo: "/fees?page=2" } }]}>
			<Routes>
				<Route path="/fees/pay" element={<RecordPaymentPage />} />
				<Route path="/fees/collect" element={<Collect />} />
			</Routes>
		</MemoryRouter></SuccessStampProvider>,
	);
}

const amount = () => screen.getByLabelText(/Amount/) as HTMLInputElement;
const save = () => screen.getByRole("button", { name: "Record payment" });

describe("RecordPaymentPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.stubGlobal("scrollTo", vi.fn());
		held.can = true;
		vi.mocked(listInvoices).mockResolvedValue([invoice(2, 100.5, "2026-08-01"), invoice(1, 200, "2026-06-01"), invoice(9, 0, "2026-05-01")] as never);
		vi.mocked(recordPayment).mockResolvedValue({ id: 1, receiptNumber: "RCT-1", amount: 300.5, paymentMethod: "CASH" } as never);
	});

	it("starts with every unpaid invoice ticked and the full amount, and records it", async () => {
		renderPage();
		expect(await screen.findByRole("checkbox", { name: "Pay Tuition Fee, INV-1" })).toBeChecked();
		expect(screen.getByRole("checkbox", { name: "Pay Hostel Fee, INV-2" })).toBeChecked();
		expect(screen.getByRole("row", { name: /Hostel Fee INV-2/ })).toBeInTheDocument();
		expect(screen.queryByText("INV-9")).not.toBeInTheDocument();
		expect(amount().value).toBe("300.5");
		fireEvent.click(save());
		expect(await screen.findByText(/collect \?enrollment=3&year=5&class=7 .*"backTo":"\/fees\?page=2"/)).toBeInTheDocument();
		expect(screen.getByRole("status")).toHaveTextContent("₹300.5 received");
		expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
		expect(recordPayment).toHaveBeenCalledTimes(1);
		expect(recordPayment).toHaveBeenCalledWith(
			expect.objectContaining({ academicYearId: 5, amount: 300.5, allocations: [{ invoiceId: 1, amount: 200 }, { invoiceId: 2, amount: 100.5 }] }),
		);
	});

	it("follows the ticked invoices, and pays the earliest due first when the amount is smaller", async () => {
		renderPage();
		fireEvent.click(await screen.findByRole("checkbox", { name: "Pay Tuition Fee, INV-1" }));
		expect(amount().value).toBe("100.5");
		fireEvent.click(screen.getByRole("checkbox", { name: "Pay Tuition Fee, INV-1" }));
		fireEvent.change(amount(), { target: { value: "250" } });
		fireEvent.click(save());
		await screen.findByText(/^collect/);
		expect(recordPayment).toHaveBeenCalledWith(
			expect.objectContaining({ amount: 250, allocations: [{ invoiceId: 1, amount: 200 }, { invoiceId: 2, amount: 50 }] }),
		);
	});

	it("refuses more than is owed, and nothing selected", async () => {
		renderPage();
		await screen.findByText("INV-1");
		fireEvent.change(amount(), { target: { value: "301" } });
		expect(screen.getByText("The selected invoices only need ₹300.5")).toBeInTheDocument();
		expect(save()).toBeDisabled();
		fireEvent.click(screen.getByRole("checkbox", { name: "Pay Tuition Fee, INV-1" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Pay Hostel Fee, INV-2" }));
		expect(amount().value).toBe("");
		expect(save()).toBeDisabled();
	});

	it("stays on the form with the reason, and no success animation, when the payment fails", async () => {
		vi.mocked(recordPayment).mockRejectedValue(new Error("offline"));
		renderPage();
		await screen.findByText("INV-1");
		fireEvent.click(save());
		expect(await screen.findByText("Failed to record payment")).toBeInTheDocument();
		expect(save()).toBeEnabled();
		expect(screen.queryByRole("status")).not.toBeInTheDocument();
	});

	it("shows no form without FEE_COLLECT", () => {
		held.can = false;
		renderPage();
		expect(screen.getByText(/don't have permission/)).toBeInTheDocument();
		expect(listInvoices).not.toHaveBeenCalled();
	});
});
