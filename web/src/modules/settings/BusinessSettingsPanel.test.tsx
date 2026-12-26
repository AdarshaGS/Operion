import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { ApiError } from "../../api/client";

vi.mock("../../api/organisationSettings", () => ({
	getOrganisationSettings: vi.fn(),
	updateOrganisationSettings: vi.fn(),
}));
vi.mock("../../api/timezones", () => ({ listTimezones: vi.fn() }));

import { getOrganisationSettings, updateOrganisationSettings } from "../../api/organisationSettings";
import { listTimezones } from "../../api/timezones";
import { BusinessSettingsPanel } from "./BusinessSettingsPanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

describe("BusinessSettingsPanel view/edit", () => {
	beforeEach(() => {
		vi.mocked(getOrganisationSettings).mockResolvedValue({
			timezone: "Asia/Kolkata",
			defaultCurrency: "INR",
			dateFormat: null,
			workingDaysMask: 0b0011111,
			logoUrl: null,
			primaryColor: "#1976d2",
		});
		vi.mocked(listTimezones).mockResolvedValue([]);
		grant("ORGANISATION_MANAGE");
	});
	afterEach(() => vi.restoreAllMocks());

	it("opens read-only with values, working days list and dashes", async () => {
		render(<BusinessSettingsPanel />);
		expect(await screen.findByText("Asia/Kolkata")).toBeInTheDocument();
		expect(screen.getByText("Monday, Tuesday, Wednesday, Thursday, Friday")).toBeInTheDocument();
		expect(screen.getAllByText("—").length).toBeGreaterThan(0);
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("Edit shows the form and Cancel discards edits", async () => {
		render(<BusinessSettingsPanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit business settings" }));
		fireEvent.change(screen.getByLabelText("Default currency"), { target: { value: "USD" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("INR")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Edit business settings" }));
		expect(screen.getByLabelText("Default currency")).toHaveValue("INR");
	});

	it("Save calls the API and returns to view mode with the saved values", async () => {
		vi.mocked(updateOrganisationSettings).mockResolvedValue({} as Awaited<ReturnType<typeof updateOrganisationSettings>>);
		render(<BusinessSettingsPanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit business settings" }));
		fireEvent.change(screen.getByLabelText("Default currency"), { target: { value: "USD" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateOrganisationSettings).toHaveBeenCalledWith(expect.objectContaining({ defaultCurrency: "USD" })));
		expect(await screen.findByText("Settings updated")).toBeInTheDocument();
		expect(screen.getByText("USD")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("keeps edit mode and shows the server message on error", async () => {
		vi.mocked(updateOrganisationSettings).mockRejectedValue(new ApiError(400, "Bad currency"));
		render(<BusinessSettingsPanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit business settings" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Bad currency")).toBeInTheDocument();
		expect(screen.getByLabelText("Default currency")).toBeInTheDocument();
	});

	it("opens in edit mode with startInEdit when no timezone is saved yet", async () => {
		vi.mocked(getOrganisationSettings).mockResolvedValue({
			timezone: null,
			defaultCurrency: null,
			dateFormat: null,
			workingDaysMask: 0,
			logoUrl: null,
			primaryColor: null,
		});
		render(<BusinessSettingsPanel startInEdit />);
		expect(await screen.findByLabelText("Default currency")).toBeInTheDocument();
	});

	it("with startInEdit, already-saved settings open read-only and Edit reopens the form with Cancel", async () => {
		render(<BusinessSettingsPanel startInEdit />);
		expect(await screen.findByText("Asia/Kolkata")).toBeInTheDocument();
		expect(screen.queryByLabelText("Default currency")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Edit business settings" }));
		expect(screen.getByLabelText("Default currency")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
	});
});
