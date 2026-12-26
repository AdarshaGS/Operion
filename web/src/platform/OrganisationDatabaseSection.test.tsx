import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrganisationDatabaseSection } from "./OrganisationDatabaseSection";
import { PlatformApiError } from "./api/platformClient";
import * as api from "./api/organisationDatabase";

vi.mock("./api/organisationDatabase");

function db(over: Partial<api.OrganisationDatabaseResponse>): api.OrganisationDatabaseResponse {
	return { organisationId: 7, mode: "SHARED", status: null, jdbcUrl: null, username: null, hasPassword: false, createdAt: null, updatedAt: null, ...over };
}

const active = db({ mode: "DEDICATED", status: "ACTIVE", jdbcUrl: "jdbc:mysql://h:3306/s", username: "svc", hasPassword: true });

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

function renderSection() {
	render(<MemoryRouter><OrganisationDatabaseSection orgId={7} /></MemoryRouter>);
}

async function openMenu() {
	fireEvent.click(await screen.findByLabelText("Database actions"));
}

async function fillForm() {
	await openMenu();
	fireEvent.click(await screen.findByText("Use a dedicated database…"));
	fireEvent.change(await screen.findByLabelText("JDBC URL"), { target: { value: "jdbc:mysql://h:3306/s" } });
	fireEvent.change(screen.getByLabelText("Username"), { target: { value: "svc" } });
	fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
}

describe("OrganisationDatabaseSection", () => {
	it("SHARED shows no inputs and opens the dialog from the menu", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValue(db({}));
		renderSection();
		expect(await screen.findByText("Shared database")).toBeTruthy();
		expect(screen.queryAllByRole("textbox").length).toBe(0);
		expect(screen.queryByRole("button", { name: "Register" })).toBeNull();
		await openMenu();
		fireEvent.click(await screen.findByText("Use a dedicated database…"));
		expect(await screen.findByLabelText("JDBC URL")).toBeTruthy();
	});

	it("register sends the body and refreshes", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValueOnce(db({})).mockResolvedValue(active);
		vi.mocked(api.registerOrganisationDatabase).mockResolvedValue({ database: active, migrationsApplied: 3, failureType: null });
		renderSection();
		await fillForm();
		fireEvent.click(screen.getByRole("button", { name: "Register" }));
		fireEvent.click(await screen.findByText("Confirm"));
		await waitFor(() =>
			expect(api.registerOrganisationDatabase).toHaveBeenCalledWith(7, { jdbcUrl: "jdbc:mysql://h:3306/s", username: "svc", password: "secret" }),
		);
		await waitFor(() => expect(api.getOrganisationDatabase).toHaveBeenCalledTimes(2));
		expect(await screen.findByText("Active")).toBeTruthy();
		expect(screen.getByText("h:3306 / s")).toBeTruthy();
	});

	it("adopt choice calls adopt", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValue(db({}));
		vi.mocked(api.adoptOrganisationDatabase).mockResolvedValue({ database: active, migrationsApplied: 0, failureType: null });
		renderSection();
		await fillForm();
		fireEvent.click(screen.getByLabelText("School with copied data (adopt)"));
		fireEvent.click(screen.getByRole("button", { name: "Adopt" }));
		fireEvent.click(await screen.findByText("Confirm"));
		await waitFor(() => expect(api.adoptOrganisationDatabase).toHaveBeenCalledTimes(1));
		expect(api.registerOrganisationDatabase).not.toHaveBeenCalled();
	});

	it("shows the server message on 409 inside the dialog", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValue(db({}));
		vi.mocked(api.registerOrganisationDatabase).mockRejectedValue(new PlatformApiError(409, "School already has data - use the upgrade runbook"));
		renderSection();
		await fillForm();
		fireEvent.click(screen.getByRole("button", { name: "Register" }));
		fireEvent.click(await screen.findByText("Confirm"));
		expect(await screen.findByText("School already has data - use the upgrade runbook")).toBeTruthy();
		expect(screen.getByLabelText("JDBC URL")).toBeTruthy();
	});

	it("ACTIVE menu has no switch-back and password is never rendered", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValue({ ...active, password: "leaky" } as api.OrganisationDatabaseResponse);
		const { container } = render(<MemoryRouter><OrganisationDatabaseSection orgId={7} /></MemoryRouter>);
		expect(await screen.findByText("Active")).toBeTruthy();
		expect(screen.getByText("Stored")).toBeTruthy();
		expect(screen.getByText("Active dedicated databases can't be switched back to shared")).toBeTruthy();
		await openMenu();
		expect(await screen.findByText("Test connection")).toBeTruthy();
		expect(screen.queryByText(/Switch back to shared/)).toBeNull();
		expect(container.textContent).not.toContain("leaky");
		expect(document.body.textContent).not.toContain("leaky");
	});

	it("UNAVAILABLE retry migration calls the API", async () => {
		vi.mocked(api.getOrganisationDatabase).mockResolvedValue({ ...active, status: "UNAVAILABLE" });
		vi.mocked(api.retryOrganisationDatabaseMigration).mockResolvedValue({ database: active, migrationsApplied: 1, failureType: null });
		renderSection();
		await openMenu();
		fireEvent.click(await screen.findByText("Retry migration"));
		await waitFor(() => expect(api.retryOrganisationDatabaseMigration).toHaveBeenCalledWith(7));
	});
});
