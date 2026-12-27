import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as performanceApi from "../../api/performance";
import { listDesignations } from "../../api/designations";
import type { AppraisalGroup, KpiMetricConfig } from "../../api/performance";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { GroupsPanel } from "./GroupsPanel";

vi.mock("../../api/performance", () => ({
	listGroups: vi.fn(),
	updateGroup: vi.fn(),
	deleteGroup: vi.fn(),
}));
vi.mock("../../api/designations", () => ({
	listDesignations: vi.fn().mockResolvedValue([
		{ id: 10, name: "Teacher", status: "ACTIVE" },
		{ id: 11, name: "Clerk", status: "ACTIVE" },
	]),
}));

const metric = (key: string, enabled: boolean, weight: number): KpiMetricConfig => ({
	metric: key, label: `Metric ${key}`, description: `About ${key}`, unit: "PERCENT", kind: "STANDARD", usesDays: false, maxTarget: 100, enabled, weight, target: 80, days: null,
});
const group = (over: Partial<AppraisalGroup>): AppraisalGroup => ({
	id: 1, name: "All staff", isDefault: true, designations: [], minScore: 80, minMetrics: 1, requireManagerRating: true, raisePercent: null,
	metrics: [metric("A", true, 40), metric("B", false, 10)], staffCount: 6, ...over,
});
const teachers = group({ id: 2, name: "Teachers", isDefault: false, designations: [{ id: 10, name: "Teacher" }], minScore: 75, minMetrics: 2, raisePercent: 5, staffCount: 4 });

beforeEach(() => {
	vi.clearAllMocks();
	setSelectedCampusId(null);
	vi.mocked(performanceApi.listGroups).mockResolvedValue([teachers, group({})]);
});

async function show() {
	render(<GroupsPanel />);
	await screen.findByText("Teachers");
}

describe("GroupsPanel", () => {
	it("is a read-only list with no inline controls, passing the campus to the list call", async () => {
		setSelectedCampusId(7);
		await show();
		expect(performanceApi.listGroups).toHaveBeenCalledWith(7);
		expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
		expect(screen.getByText("Score of 75% or more, scores on at least 2 metrics, manager rating needed")).toBeInTheDocument();
		expect(screen.getByText("5% suggested raise")).toBeInTheDocument();
		expect(screen.getByText("Default")).toBeInTheDocument();
	});

	it("cannot delete the default group but can delete another", async () => {
		await show();
		fireEvent.click(screen.getByRole("button", { name: "Actions for All staff" }));
		expect(screen.getByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
		expect(screen.queryByRole("menuitem", { name: "Delete group" })).not.toBeInTheDocument();
		fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

		vi.mocked(performanceApi.deleteGroup).mockResolvedValue(undefined);
		fireEvent.click(screen.getByRole("button", { name: "Actions for Teachers" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Delete group" }));
		expect(performanceApi.deleteGroup).not.toHaveBeenCalled();
		fireEvent.click(await screen.findByRole("button", { name: "Delete group" }));
		await waitFor(() => expect(performanceApi.deleteGroup).toHaveBeenCalledWith(2));
	});

	it("sends one complete PUT body with every metric when a group is saved", async () => {
		vi.mocked(performanceApi.updateGroup).mockResolvedValue(teachers);
		await show();
		fireEvent.click(screen.getByRole("button", { name: "Actions for Teachers" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
		const dialog = await screen.findByRole("dialog", { name: "Edit Teachers" });
		fireEvent.change(within(dialog).getByLabelText("Metric A weight"), { target: { value: "55" } });
		fireEvent.click(within(dialog).getByLabelText("Track Metric B"));
		fireEvent.change(within(dialog).getByLabelText("Minimum score (%)"), { target: { value: "70.5" } });
		fireEvent.change(within(dialog).getByLabelText("Suggested raise (%)"), { target: { value: "" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		await waitFor(() => expect(performanceApi.updateGroup).toHaveBeenCalledTimes(1));
		expect(performanceApi.updateGroup).toHaveBeenCalledWith(2, {
			name: "Teachers",
			designationIds: [10],
			minScore: 70.5,
			minMetrics: 2,
			requireManagerRating: true,
			raisePercent: null,
			metrics: [
				{ metric: "A", enabled: true, weight: 55, target: 80, days: null },
				{ metric: "B", enabled: true, weight: 10, target: 80, days: null },
			],
		});
	});

	it("keeps what was typed and shows the message when saving fails", async () => {
		const { ApiError } = await import("../../api/client");
		vi.mocked(performanceApi.updateGroup).mockRejectedValue(new ApiError(400, "Metric A: weight must be between 1 and 100"));
		await show();
		fireEvent.click(screen.getByRole("button", { name: "Actions for Teachers" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
		const dialog = await screen.findByRole("dialog", { name: "Edit Teachers" });
		fireEvent.change(within(dialog).getByLabelText("Metric A weight"), { target: { value: "500" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(await within(dialog).findByText("Metric A: weight must be between 1 and 100")).toBeInTheDocument();
		expect(within(dialog).getByLabelText("Metric A weight")).toHaveValue(500);
	});

	async function editTeachers() {
		fireEvent.click(screen.getByRole("button", { name: "Actions for Teachers" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
		return screen.findByRole("dialog", { name: "Edit Teachers" });
	}

	it("keeps the group's designations when the designation list cannot be loaded, and offers Retry", async () => {
		vi.mocked(listDesignations).mockRejectedValueOnce(new Error("offline"));
		vi.mocked(performanceApi.updateGroup).mockResolvedValue(teachers);
		await show();
		const dialog = await editTeachers();
		expect(await within(dialog).findByText("The designations could not be loaded")).toBeInTheDocument();
		expect(within(dialog).getByRole("button", { name: "Teacher" })).toBeInTheDocument();
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		await waitFor(() => expect(performanceApi.updateGroup).toHaveBeenCalled());
		expect(vi.mocked(performanceApi.updateGroup).mock.calls[0][1].designationIds).toEqual([10]);
	});

	it("does not save an emptied weight as 0", async () => {
		await show();
		const dialog = await editTeachers();
		fireEvent.change(within(dialog).getByLabelText("Metric A weight"), { target: { value: "" } });
		expect(within(dialog).getByLabelText("Metric A weight")).toHaveValue(null);
		expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
	});

	it("keeps an open dialog and what was typed when the campus changes, and shows only the newest list", async () => {
		await show();
		const dialog = await editTeachers();
		fireEvent.change(within(dialog).getByLabelText("Metric A weight"), { target: { value: "33" } });
		let slow: (groups: AppraisalGroup[]) => void = () => undefined;
		vi.mocked(performanceApi.listGroups).mockReturnValueOnce(new Promise((resolve) => { slow = resolve; }));
		act(() => setSelectedCampusId(7));
		vi.mocked(performanceApi.listGroups).mockResolvedValueOnce([group({ name: "Newest" })]);
		act(() => setSelectedCampusId(8));
		expect(await screen.findByText("Newest")).toBeInTheDocument();
		await act(async () => slow([group({ name: "Too late" })]));
		expect(screen.queryByText("Too late")).not.toBeInTheDocument();
		expect(screen.getByLabelText("Metric A weight")).toHaveValue(33);
	});
});
