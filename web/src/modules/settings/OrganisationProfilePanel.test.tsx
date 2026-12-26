import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { ApiError } from "../../api/client";

vi.mock("../../api/organisationProfile", () => ({
	getOrganisationProfile: vi.fn(),
	updateOrganisationProfile: vi.fn(),
}));

import { getOrganisationProfile, updateOrganisationProfile } from "../../api/organisationProfile";
import { OrganisationProfilePanel } from "./OrganisationProfilePanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

describe("OrganisationProfilePanel", () => {
	beforeEach(() => {
		vi.mocked(getOrganisationProfile).mockResolvedValue({
			name: "Acme School",
			legalName: "Acme Education Pvt Ltd",
			logoUrl: null,
			primaryContactName: "Asha",
			primaryContactEmail: null,
			primaryContactPhone: null,
			addressLine1: null,
			addressLine2: null,
			city: "Pune",
			state: null,
			country: null,
			pincode: null,
			taxIdentifier: null,
		});
		grant("ORGANISATION_MANAGE");
	});
	afterEach(() => vi.restoreAllMocks());

	it("opens read-only with values and dashes for empty fields", async () => {
		render(<OrganisationProfilePanel />);
		expect(await screen.findByText("Acme School")).toBeInTheDocument();
		expect(screen.getByText("Pune")).toBeInTheDocument();
		expect(screen.getAllByText("—").length).toBeGreaterThan(0);
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("Edit shows the form and Cancel discards edits", async () => {
		render(<OrganisationProfilePanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit organisation profile" }));
		const input = screen.getByLabelText(/Organisation name/);
		fireEvent.change(input, { target: { value: "Changed" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("Acme School")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Edit organisation profile" }));
		expect(screen.getByLabelText(/Organisation name/)).toHaveValue("Acme School");
	});

	it("Save calls the API and returns to view mode with the saved values", async () => {
		vi.mocked(updateOrganisationProfile).mockResolvedValue({} as Awaited<ReturnType<typeof updateOrganisationProfile>>);
		render(<OrganisationProfilePanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit organisation profile" }));
		const input = screen.getByLabelText(/Organisation name/);
		fireEvent.change(input, { target: { value: "New Name" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateOrganisationProfile).toHaveBeenCalledWith(expect.objectContaining({ name: "New Name" })));
		expect(await screen.findByText("Profile updated")).toBeInTheDocument();
		expect(screen.getByText("New Name")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("keeps edit mode and shows the server message on error", async () => {
		vi.mocked(updateOrganisationProfile).mockRejectedValue(new ApiError(400, "Name is taken"));
		render(<OrganisationProfilePanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit organisation profile" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Name is taken")).toBeInTheDocument();
		expect(screen.getByLabelText(/Organisation name/)).toBeInTheDocument();
	});

	it("opens in edit mode with startInEdit while the primary contact is incomplete", async () => {
		render(<OrganisationProfilePanel startInEdit />);
		expect(await screen.findByLabelText(/Organisation name/)).toBeInTheDocument();
	});

	it("with startInEdit, a complete profile opens read-only", async () => {
		vi.mocked(getOrganisationProfile).mockResolvedValue({
			name: "Acme School",
			legalName: null,
			logoUrl: null,
			primaryContactName: "Asha",
			primaryContactEmail: "asha@example.com",
			primaryContactPhone: null,
			addressLine1: null,
			addressLine2: null,
			city: null,
			state: null,
			country: null,
			pincode: null,
			taxIdentifier: null,
		});
		render(<OrganisationProfilePanel startInEdit />);
		expect(await screen.findByText("asha@example.com")).toBeInTheDocument();
		expect(screen.queryByLabelText(/Organisation name/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit organisation profile" })).toBeInTheDocument();
	});

	it("hides Edit without ORGANISATION_MANAGE", async () => {
		grant("STUDENT_VIEW");
		render(<OrganisationProfilePanel />);
		expect(await screen.findByText("Acme School")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Edit organisation profile" })).not.toBeInTheDocument();
	});
});
