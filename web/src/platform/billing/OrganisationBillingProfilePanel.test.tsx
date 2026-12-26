import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrganisationBillingProfilePanel } from "./OrganisationBillingProfilePanel";
import * as api from "../api/billingProfile";
import { PlatformApiError } from "../api/platformClient";

vi.mock("../api/billingProfile");

const saved = {
	organisationId: 5, legalName: "Sunrise School", addressLine1: null, addressLine2: null, city: null, stateCode: "27",
	pincode: null, gstin: "27AAPFU0939F1ZV", contactName: null, contactEmail: null, contactPhone: null, poNumber: null, version: 3,
};

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

const full = { ...saved, addressLine1: "Main Road", addressLine2: "Mandikal", city: "Chikkaballapur", stateCode: "29", pincode: "562101", gstin: null };

async function openForm() {
	fireEvent.click(await screen.findByRole("button", { name: "Edit billing profile" }));
}

describe("OrganisationBillingProfilePanel", () => {
	it("shows the values read-only with no textboxes", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(full);
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		expect(await screen.findByText("Main Road, Mandikal, Chikkaballapur, Karnataka \u2013 562101")).toBeInTheDocument();
		expect(screen.getByText("Karnataka (29)")).toBeInTheDocument();
		expect(screen.getByText("Sunrise School")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("shows an empty state on 404 and Add opens the form", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(null);
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		expect(await screen.findByText("No billing profile yet. Add one so invoices can be issued.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Add billing profile" }));
		expect(await screen.findByLabelText("Legal name")).toHaveValue("");
	});

	it("Cancel discards changes and returns to the view", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(saved);
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		await openForm();
		fireEvent.change(screen.getByLabelText("Legal name"), { target: { value: "Changed" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(await screen.findByText("Sunrise School")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		expect(api.updateOrganisationBillingProfile).not.toHaveBeenCalled();
	});

	it("changes the selected state from the dropdown", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(full);
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		await openForm();
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "State" }));
		fireEvent.click(await screen.findByRole("option", { name: "32 - Kerala" }));
		expect(screen.getByRole("combobox", { name: "State" })).toHaveTextContent("32 - Kerala");
	});

	it("blocks save on an invalid GSTIN", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(saved);
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		await openForm();
		fireEvent.change(screen.getByLabelText("GSTIN"), { target: { value: "27AAPFU0939F1ZW" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText(/checksum/)).toBeInTheDocument();
		expect(api.updateOrganisationBillingProfile).not.toHaveBeenCalled();
	});

	it("saves with the loaded version and returns to the view", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(saved);
		vi.mocked(api.updateOrganisationBillingProfile).mockResolvedValue({ ...saved, legalName: "Sunrise Updated", version: 4 });
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		await openForm();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.updateOrganisationBillingProfile).toHaveBeenCalled());
		const [id, body] = vi.mocked(api.updateOrganisationBillingProfile).mock.calls[0];
		expect(id).toBe(5);
		expect(body).toMatchObject({ gstin: "27AAPFU0939F1ZV", stateCode: "27", version: 3 });
		expect(await screen.findByText("Billing profile saved.")).toBeInTheDocument();
		expect(screen.getByText("Sunrise Updated")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("offers a reload on a stale version and stays in edit mode", async () => {
		vi.mocked(api.getOrganisationBillingProfile).mockResolvedValue(saved);
		vi.mocked(api.updateOrganisationBillingProfile).mockRejectedValue(new PlatformApiError(409, "stale"));
		render(<OrganisationBillingProfilePanel organisationId={5} />);
		await openForm();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
		expect(screen.getByLabelText("Legal name")).toBeInTheDocument();
	});
});
