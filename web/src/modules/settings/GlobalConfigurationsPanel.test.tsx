import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
	label: "Maker checker approval for payroll runs",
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

	it("shows a read-only list and edits only the value, in the row", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(updateGlobalConfiguration).mockResolvedValue({ ...item, value: "false" });
		render(<GlobalConfigurationsPanel />);
		expect(await screen.findByText(item.label)).toBeInTheDocument();
		expect(within(screen.getAllByRole("row")[1]).getAllByRole("cell").slice(2, 5).map((c) => c.textContent)).toEqual(["Payroll", "On", "On"]);
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: `Actions for ${item.label}` }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
		const row = screen.getAllByRole("row")[1];
		const toggle = await within(row).findByRole("switch", { name: `Value of ${item.label}` });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		expect(within(row).getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.click(toggle);
		expect(updateGlobalConfiguration).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateGlobalConfiguration).toHaveBeenCalledWith(item.key, "false"));
		await waitFor(() => expect(screen.queryByRole("switch")).not.toBeInTheDocument());
		expect(screen.getByText("Off")).toBeInTheDocument();
	});

	it("Cancel leaves the value alone, and a failed save keeps the row in edit", async () => {
		grant("ORGANISATION_MANAGE");
		vi.mocked(updateGlobalConfiguration).mockReset().mockRejectedValue(new Error("down"));
		render(<GlobalConfigurationsPanel />);
		async function edit() {
			fireEvent.click(await screen.findByRole("button", { name: `Actions for ${item.label}` }));
			fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
			fireEvent.click(await screen.findByRole("switch"));
		}
		await edit();
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
		expect(updateGlobalConfiguration).not.toHaveBeenCalled();
		await edit();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Failed to update the setting")).toBeInTheDocument();
		expect(screen.getByRole("switch")).not.toBeChecked();
	});

	it("keeps the explanation behind the info icon beside the setting", async () => {
		grant();
		render(<GlobalConfigurationsPanel />);
		const info = await screen.findByRole("button", { name: `About ${item.label}` });
		expect(screen.queryByText(item.description)).toBeNull();
		fireEvent.mouseOver(info);
		expect(await screen.findByText(item.description)).toBeInTheDocument();
	});

	it("hides the menu without ORGANISATION_MANAGE", async () => {
		grant();
		render(<GlobalConfigurationsPanel />);
		expect(await screen.findByText(item.label)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
		expect(screen.queryByRole("switch")).not.toBeInTheDocument();
	});

	describe("search and module filter", () => {
		const attendance = { ...item, key: "PERIOD", label: "Period-wise attendance", description: "Teachers mark each period.", module: "attendance", value: "false", defaultValue: "false" };

		beforeEach(async () => {
			grant("ORGANISATION_MANAGE");
			vi.mocked(listGlobalConfigurations).mockResolvedValue([item, attendance]);
			render(<GlobalConfigurationsPanel />);
			await screen.findByText(item.label);
		});

		it("expands the search icon into an input that narrows the rows", () => {
			expect(screen.queryByRole("textbox")).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: "Search configurations" }));
			fireEvent.change(screen.getByRole("textbox", { name: "Search configurations" }), { target: { value: "PERIOD" } });
			expect(screen.getByText(attendance.label)).toBeInTheDocument();
			expect(screen.queryByText(item.label)).toBeNull();
			// The ID stays the setting's own when the list is narrowed.
			expect(within(screen.getAllByRole("row")[1]).getAllByRole("cell")[0]).toHaveTextContent("2");
			fireEvent.change(screen.getByRole("textbox", { name: "Search configurations" }), { target: { value: "zzz" } });
			expect(screen.getByText(/No configurations match/)).toBeInTheDocument();
		});

		it("expands the filter icon into a module picker that narrows the rows", async () => {
			expect(screen.queryByRole("combobox", { name: /Module/ })).toBeNull();
			fireEvent.click(screen.getByRole("button", { name: "Filters" }));
			fireEvent.mouseDown(screen.getByRole("combobox", { name: /Module/ }));
			expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["All modules", "Attendance", "Payroll"]);
			fireEvent.click(screen.getByRole("option", { name: "Payroll" }));
			await waitFor(() => expect(screen.queryByText(attendance.label)).toBeNull());
			expect(screen.getByText(item.label)).toBeInTheDocument();
		});
	});
});
