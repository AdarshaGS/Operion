import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PlatformInvoicePage } from "./PlatformInvoicePage";
import * as api from "./api/platformInvoices";
import { PlatformApiError } from "./api/platformClient";

vi.mock("./api/platformInvoices");

const base: api.PlatformInvoiceResponse = {
	id: 7, organisationId: 5, subscriptionId: 1, periodStart: "2026-04-01", periodEnd: "2026-04-30", studentCountAtBilling: 0,
	amount: 1000, status: "DRAFT", issuedAt: "", dueDate: "2026-05-10", paidAt: null, documentType: "INVOICE", invoiceNumber: null,
	legacy: false, financialYear: null, invoiceDate: null, placeOfSupply: "27", placeOfSupplyName: "Maharashtra", supplyType: "INTRA_STATE",
	currency: "INR", taxableTotal: 1000, cgstTotal: 90, sgstTotal: 90, igstTotal: 0, roundOff: 0, amountInWords: "One Thousand One Hundred Eighty Rupees Only",
	version: 2, poNumber: null, notes: null, originalInvoiceId: null, originalInvoiceNumber: null, correctedFromId: null, cancelReason: null,
	cancelledAt: null, supplier: null, recipient: null,
	lines: [{ lineNo: 1, description: "Platform fee", sac: "9983", quantity: 1, unitPrice: 1000, discount: 0, gstRate: 18, taxableValue: 1000, cgst: 90, sgst: 90, igst: 0, lineTotal: 1180 }],
};

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/platform/invoices/7"]}>
			<Routes>
				<Route path="/platform/invoices/:invoiceId" element={<PlatformInvoicePage />} />
				<Route path="/platform/invoices/:invoiceId/x" element={<div />} />
			</Routes>
		</MemoryRouter>,
	);
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("PlatformInvoicePage", () => {
	it("saves a draft with its version and shows the server totals", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue(base);
		vi.mocked(api.saveInvoiceDraft).mockResolvedValue({ ...base, version: 3, cgstTotal: 135, sgstTotal: 135, amount: 1770, amountInWords: "One Thousand Seven Hundred Seventy Rupees Only" });
		renderPage();
		const price = await screen.findByLabelText("Unit price 1");
		fireEvent.change(price, { target: { value: "1500" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.saveInvoiceDraft).toHaveBeenCalled());
		const [id, body] = vi.mocked(api.saveInvoiceDraft).mock.calls[0];
		expect(id).toBe(7);
		expect(body.version).toBe(2);
		expect(body.lines[0]).toMatchObject({ description: "Platform fee", sac: "9983", unitPrice: 1500, gstRate: 18 });
		expect(await screen.findByText(/One Thousand Seven Hundred Seventy/)).toBeInTheDocument();
		expect(screen.getByText(/CGST: ₹135\.00/)).toBeInTheDocument();
	});

	it("issues only after the confirm dialog", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue(base);
		vi.mocked(api.issueInvoice).mockResolvedValue({ ...base, status: "ISSUED", invoiceNumber: "OPN/26-27/0001" });
		vi.mocked(api.listInvoices).mockResolvedValue([]);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Issue" }));
		expect(screen.getByText(/Issuing assigns the invoice number and locks it/)).toBeInTheDocument();
		expect(api.issueInvoice).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Confirm issue" }));
		await waitFor(() => expect(api.issueInvoice).toHaveBeenCalledWith(7));
		expect(await screen.findByRole("button", { name: "Download PDF" })).toBeInTheDocument();
	});

	it("shows the server message with settings links when issue fails", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue(base);
		vi.mocked(api.issueInvoice).mockRejectedValue(new PlatformApiError(400, "Set the company GSTIN and state in the company profile before issuing an invoice"));
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Issue" }));
		fireEvent.click(screen.getByRole("button", { name: "Confirm issue" }));
		expect(await screen.findByText(/Set the company GSTIN/)).toBeInTheDocument();
		expect(await screen.findByRole("link", { name: "Platform settings" })).toHaveAttribute("href", "/platform/settings");
	});

	it("disables Correct on a paid invoice", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue({ ...base, status: "PAID", invoiceNumber: "OPN/26-27/0001" });
		vi.mocked(api.listInvoices).mockResolvedValue([]);
		renderPage();
		const button = await screen.findByRole("button", { name: "Correct invoice" });
		expect(button).toBeDisabled();
		expect(screen.queryByRole("button", { name: "Mark paid" })).not.toBeInTheDocument();
	});

	it("shows the legacy banner and still allows Mark paid", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue({ ...base, status: "ISSUED", legacy: true, lines: [] });
		vi.mocked(api.listInvoices).mockResolvedValue([]);
		renderPage();
		expect(await screen.findByText(/Legacy invoice \(before GST invoicing\) — no PDF or correction/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Mark paid" })).toBeEnabled();
		expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Correct invoice" })).not.toBeInTheDocument();
	});

	it("corrects an issued invoice with a reason", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue({ ...base, status: "ISSUED", invoiceNumber: "OPN/26-27/0001" });
		vi.mocked(api.listInvoices).mockResolvedValue([]);
		vi.mocked(api.correctInvoice).mockResolvedValue({ creditNote: { ...base, id: 8, documentType: "CREDIT_NOTE", status: "ISSUED", invoiceNumber: "CN/1" }, newDraft: { ...base, id: 9 } });
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Correct invoice" }));
		fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "Wrong amount" } });
		fireEvent.click(screen.getByRole("button", { name: "Issue credit note" }));
		await waitFor(() => expect(api.correctInvoice).toHaveBeenCalledWith(7, "Wrong amount"));
	});

	it("has a Back arrow that goes one level up to /platform/invoices", async () => {
		vi.mocked(api.getInvoice).mockResolvedValue(base);
		render(
			<MemoryRouter initialEntries={["/platform/invoices/7"]}>
				<Routes>
					<Route path="/platform/invoices/:invoiceId" element={<PlatformInvoicePage />} />
					<Route path="/platform/invoices" element={<div>INVOICES PARENT</div>} />
				</Routes>
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByRole("button", { name: "Back to invoices" }));
		expect(await screen.findByText("INVOICES PARENT")).toBeInTheDocument();
	});
});
