import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/globalConfigurations", () => ({
	listGlobalConfigurations: vi.fn(),
	updateGlobalConfiguration: vi.fn(),
}));

import { listGlobalConfigurations, updateGlobalConfiguration } from "../../api/globalConfigurations";
import { GlobalConfigurationsPanel } from "./GlobalConfigurationsPanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

const item = {
	key: "PAYROLL_SECOND_APPROVER_REQUIRED",
	label: "Second person must approve payroll runs",
	description: "When on, the submitter cannot approve their own run.",
	module: "payroll",
	type: "BOOLEAN" as const,
	value: "true",
	defaultValue: "true",
	updatedAt: null,
};

describe("GlobalConfigurationsPanel", () => {
	beforeEach(() => {
		vi.mocked(listGlobalConfigurations).mockResolvedValue([item]);
	});
	afterEach(() => vi.restoreAllMocks());

	it("shows a read-only list and saves through the menu and dialog", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(updateGlobalConfiguration).mockResolvedValue({ ...item, value: "false" });
		render(<GlobalConfigurationsPanel />);
		expect(await screen.findByText(item.label)).toBeInTheDocument();
		expect(screen.getByText("Default: on")).toBeInTheDocument();
		expect(screen.getByText("On")).toBeInTheDocument();
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: `Actions for ${item.label}` }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
		fireEvent.click(await screen.findByRole("switch"));
		expect(updateGlobalConfiguration).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateGlobalConfiguration).toHaveBeenCalledWith(item.key, "false"));
		expect(await screen.findByText("Off")).toBeInTheDocument();
	});

	it("hides the menu without ORGANISATION_MANAGE", async () => {
		grant();
		render(<GlobalConfigurationsPanel />);
		expect(await screen.findByText(item.label)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
	});
});
