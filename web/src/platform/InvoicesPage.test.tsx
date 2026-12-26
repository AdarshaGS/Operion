import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { InvoicesPage } from "./InvoicesPage";
import * as api from "./api/platformInvoices";
import * as orgs from "./api/organisations";

vi.mock("./api/platformInvoices");
vi.mock("./api/organisations");

const invoice = { id: 1, organisationId: 5, periodStart: "2026-04-01", periodEnd: "2026-04-30", amount: 1180, status: "ISSUED", documentType: "INVOICE", invoiceNumber: "OPN/26-27/0001", invoiceDate: "2026-05-01", dueDate: "2026-05-10" } as api.PlatformInvoiceResponse;
const draft = { ...invoice, id: 2, status: "DRAFT", invoiceNumber: null, invoiceDate: null } as api.PlatformInvoiceResponse;

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("InvoicesPage", () => {
	it("shows number, type and status and passes filters to the API", async () => {
		vi.mocked(orgs.listOrganisations).mockResolvedValue([{ id: 5, name: "Sunrise School" } as orgs.OrganisationResponse]);
		vi.mocked(api.listAllInvoices).mockResolvedValue([invoice, draft]);
		render(<MemoryRouter><InvoicesPage /></MemoryRouter>);
		expect(await screen.findByText("OPN/26-27/0001")).toBeInTheDocument();
		expect(screen.getByText("Draft")).toBeInTheDocument();

		fireEvent.mouseDown(screen.getByLabelText("Type"));
		fireEvent.click(within(screen.getByRole("listbox")).getByText("Credit note"));
		await waitFor(() => expect(api.listAllInvoices).toHaveBeenLastCalledWith({ type: "CREDIT_NOTE", status: undefined }));

		fireEvent.mouseDown(screen.getByLabelText("Status"));
		fireEvent.click(within(screen.getByRole("listbox")).getByText("PAID"));
		await waitFor(() => expect(api.listAllInvoices).toHaveBeenLastCalledWith({ type: "CREDIT_NOTE", status: "PAID" }));
	});
});
