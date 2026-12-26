import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PlatformSettingsPage } from "./PlatformSettingsPage";
import * as billing from "./api/billingProfile";
import * as settings from "./api/settings";

vi.mock("./api/billingProfile");
vi.mock("./api/settings");
vi.mock("./layout/PlatformPageTitle", () => ({ PlatformPageTitle: () => null }));

const profile: billing.CompanyProfile = {
	legalName: "Operion Pvt Ltd", tradeName: null, addressLine1: null, addressLine2: null, city: null, stateCode: "29", pincode: null,
	gstin: null, pan: null, bankName: null, bankAccountNumber: null, bankIfsc: null, bankBranch: null, logoDataUri: null,
	invoiceNumberFormat: "OP/{FY}/{SEQ:4}", creditNoteNumberFormat: "OP/CN/{FY}/{SEQ:3}", defaultSac: null, defaultGstRate: 18,
	paymentTermsDays: 15, invoiceFooter: null, version: 2,
};

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

function setup() {
	vi.mocked(settings.getPlatformSettings).mockResolvedValue({ trialDays: 14 });
	vi.mocked(billing.getCompanyProfile).mockResolvedValue(profile);
	render(<PlatformSettingsPage />);
}

async function openForm() {
	fireEvent.click(await screen.findByRole("button", { name: "Edit company details" }));
}

function save() {
	const form = screen.getByLabelText("Legal name").closest("form") as HTMLElement;
	fireEvent.click(within(form).getByRole("button", { name: "Save" }));
}

describe("PlatformSettingsPage company profile", () => {
	it("shows the company details read-only with no profile textboxes", async () => {
		setup();
		expect(await screen.findByText("Operion Pvt Ltd")).toBeInTheDocument();
		expect(screen.getByText("Karnataka (29)")).toBeInTheDocument();
		expect(screen.queryByLabelText("Legal name")).not.toBeInTheDocument();
	});

	it("shows an empty state when nothing is set and Add opens the form", async () => {
		vi.mocked(settings.getPlatformSettings).mockResolvedValue({ trialDays: 14 });
		vi.mocked(billing.getCompanyProfile).mockResolvedValue({ ...profile, legalName: null, gstin: null });
		render(<PlatformSettingsPage />);
		expect(await screen.findByText("Company details not set")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Add company details" }));
		expect(await screen.findByLabelText("Legal name")).toHaveValue("");
	});

	it("Cancel discards changes and returns to the view", async () => {
		setup();
		await openForm();
		fireEvent.change(screen.getByLabelText("Legal name"), { target: { value: "Changed" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(await screen.findByText("Operion Pvt Ltd")).toBeInTheDocument();
		expect(screen.queryByLabelText("Legal name")).not.toBeInTheDocument();
		expect(billing.updateCompanyProfile).not.toHaveBeenCalled();
	});

	it("shows a live sample of the invoice number", async () => {
		setup();
		await openForm();
		expect(await screen.findByText("Next invoice will look like OP/26-27/0001")).toBeInTheDocument();
		const input = screen.getByLabelText("Invoice number format");
		fireEvent.change(input, { target: { value: "AB-{FY}-{SEQ:3}" } });
		expect(await screen.findByText("Next invoice will look like AB-26-27-001")).toBeInTheDocument();
	});

	it("saves the profile with its version and returns to the view", async () => {
		setup();
		vi.mocked(billing.updateCompanyProfile).mockResolvedValue({ ...profile, version: 3 });
		await openForm();
		save();
		await waitFor(() => expect(billing.updateCompanyProfile).toHaveBeenCalled());
		expect(vi.mocked(billing.updateCompanyProfile).mock.calls[0][0]).toMatchObject({
			legalName: "Operion Pvt Ltd", stateCode: "29", defaultGstRate: 18, paymentTermsDays: 15, version: 2,
		});
		expect(await screen.findByText("Company profile saved.")).toBeInTheDocument();
		expect(screen.queryByLabelText("Legal name")).not.toBeInTheDocument();
	});

	it("blocks save when the format is too long", async () => {
		setup();
		await openForm();
		const input = await screen.findByLabelText("Invoice number format");
		fireEvent.change(input, { target: { value: "OPERION/{FY}/{SEQ:6}" } });
		save();
		expect(await screen.findByText(/at most 16/)).toBeInTheDocument();
		expect(billing.updateCompanyProfile).not.toHaveBeenCalled();
	});
});
