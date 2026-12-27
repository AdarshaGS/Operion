import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as performanceApi from "../../api/performance";
import type { AppraisalGroup } from "../../api/performance";
import { AddGroupPage } from "./AddGroupPage";
import { PerformancePage } from "./PerformancePage";

vi.mock("../../api/performance", () => ({
	listCycleSummaries: vi.fn(),
	getCycleOverview: vi.fn(),
	listGroups: vi.fn(),
	createGroup: vi.fn(),
	updateGroup: vi.fn(),
	deleteGroup: vi.fn(),
}));
vi.mock("../../api/designations", () => ({ listDesignations: vi.fn().mockResolvedValue([]) }));

const metric = (key: string, enabled: boolean) => ({
	metric: key, label: `Metric ${key}`, description: `About ${key}`, unit: "PERCENT" as const, kind: "STANDARD" as const,
	usesDays: false, maxTarget: 100, enabled, weight: 10, target: 80, days: null,
});
const allStaff: AppraisalGroup = {
	id: 1, name: "All staff", isDefault: true, designations: [], minScore: 80, minMetrics: 1, requireManagerRating: true, raisePercent: null,
	metrics: [metric("A", true), metric("B", false)], staffCount: 6,
};

function open(path: string, ...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	const router = createMemoryRouter([
		{ path: "/performance", element: <PerformancePage /> },
		{ path: "/performance/groups/new", element: <AddGroupPage /> },
	], { initialEntries: [path] });
	render(<RouterProvider router={router} />);
	return router;
}

/** Staff, then Groups and metrics, then Add group, all through the actions menu. */
async function openFromMenu() {
	const router = open("/performance?cycle=3", "KPI_VIEW", "KPI_MANAGE");
	await screen.findByRole("tab", { name: "Staff" });
	fireEvent.click(screen.getByRole("button", { name: "Performance actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name: "Groups and metrics" }));
	await screen.findByRole("table", { name: "Groups" });
	await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
	fireEvent.click(screen.getByRole("button", { name: "Performance actions" }));
	fireEvent.click(screen.getByRole("menuitem", { name: "Add group" }));
	await screen.findByLabelText(/Group name/);
	expect(router.state.location.pathname).toBe("/performance/groups/new");
	return router;
}

async function expectGroupsPage() {
	expect(await screen.findByRole("heading", { name: "Groups and metrics" })).toBeInTheDocument();
	expect(await screen.findByRole("table", { name: "Groups" })).toBeInTheDocument();
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([]);
	vi.mocked(performanceApi.listGroups).mockResolvedValue([allStaff]);
});

describe("AddGroupPage", () => {
	it("adds a group with every metric off, copied from the default group, and returns to Groups and metrics", async () => {
		vi.mocked(performanceApi.createGroup).mockResolvedValue({ ...allStaff, id: 2, name: "Admin", isDefault: false });
		await openFromMenu();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: "Admin" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await expectGroupsPage();
		const body = vi.mocked(performanceApi.createGroup).mock.calls[0][0];
		expect(body.name).toBe("Admin");
		expect(body.metrics.map((m) => [m.metric, m.enabled])).toEqual([["A", false], ["B", false]]);
	});

	it("returns to Groups and metrics with the back arrow, and the browser's Back then goes to Staff", async () => {
		const router = await openFromMenu();
		fireEvent.click(screen.getByRole("button", { name: "Back to groups and metrics" }));
		await expectGroupsPage();
		expect(performanceApi.createGroup).not.toHaveBeenCalled();
		await act(async () => { await router.navigate(-1); });
		expect(await screen.findByRole("tab", { name: "Staff", selected: true })).toBeInTheDocument();
		expect(router.state.location.search).toBe("?cycle=3");
	});

	it("returns to Groups and metrics with the browser's Back", async () => {
		const router = await openFromMenu();
		await act(async () => { await router.navigate(-1); });
		await expectGroupsPage();
	});

	it("returns to Groups and metrics when the page was opened by its address", async () => {
		open("/performance/groups/new", "KPI_VIEW", "KPI_MANAGE");
		await screen.findByLabelText(/Group name/);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		await expectGroupsPage();
	});

	it("does not save a weight or a number of metrics with decimals", async () => {
		await openFromMenu();
		fireEvent.change(screen.getByLabelText(/Group name/), { target: { value: "Drivers" } });
		const save = screen.getByRole("button", { name: "Save" });
		expect(save).toBeEnabled();
		fireEvent.change(screen.getByLabelText("Metric A weight"), { target: { value: "12.5" } });
		expect(save).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Metric A weight"), { target: { value: "12" } });
		expect(save).toBeEnabled();
		fireEvent.change(screen.getByLabelText("Minimum metrics with a score"), { target: { value: "1.5" } });
		expect(save).toBeDisabled();
		expect(screen.getByText("Enter a whole number")).toBeInTheDocument();
	});

	it("sends someone who cannot manage groups to Performance", async () => {
		const router = open("/performance/groups/new", "KPI_VIEW");
		expect(await screen.findByRole("tab", { name: "Staff" })).toBeInTheDocument();
		expect(router.state.location.pathname).toBe("/performance");
		expect(performanceApi.listGroups).not.toHaveBeenCalled();
	});
});
