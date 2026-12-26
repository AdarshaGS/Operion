import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PlatformConfigurationsPage } from "./PlatformConfigurationsPage";
import { PlatformApiError } from "./api/platformClient";
import * as api from "./api/platformConfigurations";

vi.mock("./api/platformConfigurations");
vi.mock("./layout/PlatformPageTitle", () => ({ PlatformPageTitle: () => null }));

function item(over: Partial<api.PlatformConfigurationItem>): api.PlatformConfigurationItem {
	return {
		name: "x", label: "X label", module: "TENANCY", type: "BOOLEAN", description: "desc", defaultValue: "false", min: null, max: null,
		allowedValues: null, effectiveValue: "false", value: "false", enabled: true, dateValue: null, trapDoor: false,
		version: 3, lastModified: null, ...over,
	};
}

const groups: api.PlatformConfigurationGroup[] = [
	{ module: "TENANCY", label: "Tenancy", items: [item({ name: "tenancy.flag", label: "Flag label" }), item({ name: "tenancy.limit", label: "Limit label", type: "INTEGER", value: "5", effectiveValue: "5", min: 1, max: 10, trapDoor: true })] },
	{ module: "BILLING", label: "Billing", items: [item({ name: "billing.mode", label: "Mode label", module: "BILLING", type: "CHOICE", allowedValues: ["A", "B"], value: "A", effectiveValue: "A" })] },
];

async function openEdit(label: string) {
	fireEvent.click(await screen.findByLabelText(`Actions for ${label}`));
	fireEvent.click(await screen.findByText("Edit"));
	await screen.findByRole("dialog");
}

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("PlatformConfigurationsPage", () => {
	it("renders a read-only list with labels and readable values", async () => {
		vi.mocked(api.listPlatformConfigurations).mockResolvedValue(groups);
		render(<PlatformConfigurationsPage />);
		expect(await screen.findByText("Tenancy")).toBeTruthy();
		expect(screen.getByText("Billing")).toBeTruthy();
		expect(screen.getByText("Flag label")).toBeTruthy();
		expect(screen.getByText("tenancy.limit")).toBeTruthy();
		expect(screen.getByText("Trap door")).toBeTruthy();
		expect(screen.getByText("Off")).toBeTruthy();
		expect(screen.getByText("5")).toBeTruthy();
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(screen.queryByRole("spinbutton")).toBeNull();
	});

	it("opens the edit dialog from the actions menu", async () => {
		vi.mocked(api.listPlatformConfigurations).mockResolvedValue(groups);
		render(<PlatformConfigurationsPage />);
		await openEdit("Flag label");
		expect(screen.getByRole("heading", { name: "Flag label" })).toBeTruthy();
		expect(screen.getByLabelText("Use custom value")).toBeTruthy();
	});

	it("saves value, enabled and version from the dialog", async () => {
		vi.mocked(api.listPlatformConfigurations).mockResolvedValue(groups);
		vi.mocked(api.updatePlatformConfiguration).mockResolvedValue(item({ name: "tenancy.flag", label: "Flag label", value: "true", effectiveValue: "true", version: 4 }));
		render(<PlatformConfigurationsPage />);
		await openEdit("Flag label");
		fireEvent.click(screen.getByLabelText("Value"));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(api.updatePlatformConfiguration).toHaveBeenCalledWith("tenancy.flag", { value: "true", enabled: true, dateValue: null, version: 3 }),
		);
	});

	it("blocks an out-of-range integer client-side", async () => {
		vi.mocked(api.listPlatformConfigurations).mockResolvedValue(groups);
		render(<PlatformConfigurationsPage />);
		await openEdit("Limit label");
		fireEvent.change(screen.getByLabelText("Value"), { target: { value: "99" } });
		expect(screen.getByText("Must be at most 10")).toBeTruthy();
		expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
		expect(api.updatePlatformConfiguration).not.toHaveBeenCalled();
	});

	it("shows a message and refetches on 409", async () => {
		vi.mocked(api.listPlatformConfigurations).mockResolvedValue(groups);
		vi.mocked(api.updatePlatformConfiguration).mockRejectedValue(new PlatformApiError(409, "stale"));
		render(<PlatformConfigurationsPage />);
		await openEdit("Flag label");
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Changed by someone else, reloaded")).toBeTruthy();
		expect(api.listPlatformConfigurations).toHaveBeenCalledTimes(2);
	});
});
