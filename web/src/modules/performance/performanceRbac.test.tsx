import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as performanceApi from "../../api/performance";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { PerformancePage } from "./PerformancePage";
import { StaffAppraisalPage } from "./StaffAppraisalPage";

vi.mock("../../api/performance", () => ({
	listCycleSummaries: vi.fn().mockResolvedValue([]),
	getCycleOverview: vi.fn(),
	listCycles: vi.fn().mockResolvedValue([{ id: 3, name: "Term 1", startDate: "2026-01-01", endDate: "2026-03-31", status: "OPEN" }]),
	getAppraisal: vi.fn().mockResolvedValue({
		cycle: { id: 3, name: "Term 1", startDate: "2026-01-01", endDate: "2026-03-31", status: "OPEN" },
		scorecard: { from: "2026-01-01", to: "2026-03-31", groups: [], teachers: [] },
		feedback: [],
		goals: [],
		staff: {
			name: "Asha Nair", employeeCode: "EMP-1", designation: "Teacher", department: "Science",
			presencePercent: null, presenceSample: 0, presenceTarget: null, reviewStatus: "PENDING", managerRating: null,
			groupName: "All staff", eligible: false, reasons: ["No score yet"],
				canRateAsManager: true, reportingManagerName: null, staffProfileId: 5, acknowledgedAt: null,
		},
	}),
	getAppraisalRaise: vi.fn().mockResolvedValue({ eligible: false, reason: "The cycle is still open.", managerRating: null, currentBasic: null, currentEffectiveFrom: null, applied: null }),
	applyAppraisalRaise: vi.fn(),
	giveFeedback: vi.fn(),
	addGoal: vi.fn(),
	updateGoal: vi.fn(),
	closeCycle: vi.fn(),
	createCycle: vi.fn(),
	listGroups: vi.fn().mockResolvedValue([]),
	updateGroup: vi.fn(),
	createGroup: vi.fn(),
	deleteGroup: vi.fn(),
	getScorecard: vi.fn(),
}));
vi.mock("../../api/designations", () => ({ listDesignations: vi.fn().mockResolvedValue([]) }));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.clearAllMocks();
});
afterEach(() => vi.restoreAllMocks());

const openCycle = { id: 3, name: "Appraisal 2026", startDate: "2026-12-15", endDate: "2027-03-31", status: "OPEN" as const };
const closedCycle = { ...openCycle, id: 2, name: "Appraisal 2025", status: "CLOSED" as const };

function summary(cycle: typeof openCycle | typeof closedCycle, pending = 4, blockingClose = 0) {
	return { cycle, staffCount: 10, completed: 10 - pending, pending, blockingClose };
}

function overviewFor(cycle: typeof openCycle | typeof closedCycle, name = "Asha Nair") {
	return {
		cycle, metricsConfigured: true, presenceTarget: null, groups: [],
		summary: { totalStaff: 1, pending: 1, completed: 0, averageScore: null, scoredCount: 0, averageManagerRating: null, eligible: 0 },
		staff: [{
			personId: 9, name, employeeCode: "EMP-1", designation: "Teacher", department: "Science", presencePercent: null, overallScore: null,
			reviewStatus: "PENDING", managerRating: null, selfAppraisalSubmitted: false, goalCount: 0, goalsAchieved: 0, lastUpdated: null,
			groupId: 1, groupName: "All staff", scoredMetrics: 0, eligible: false, reasons: ["No score yet"], topPerformer: false,
		}],
		insights: { departments: [], managerRatingCounts: [0, 0, 0, 0, 0], goals: { total: 0, open: 0, achieved: 0, partlyAchieved: 0, missed: 0 }, presenceTrend: [] },
	} as unknown as Awaited<ReturnType<typeof performanceApi.getCycleOverview>>;
}

const metric = (key: string, enabled: boolean, weight: number) => ({
	metric: key, label: `Metric ${key}`, description: `About ${key}`, unit: "PERCENT" as const, kind: "STANDARD" as const,
	usesDays: false, maxTarget: 100, enabled, weight, target: 80, days: null,
});

describe("PerformancePage RBAC (KPI_MANAGE)", () => {
	beforeEach(() => {
		setSelectedCampusId(null);
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([summary(openCycle)]);
		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(openCycle));
		vi.mocked(performanceApi.getScorecard).mockResolvedValue({ from: "2026-01-01", to: "2026-01-31", groups: [], teachers: [] });
	});

	function renderPage() {
		render(<MemoryRouter><PerformancePage /></MemoryRouter>);
	}
	const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Performance actions" }));

	it("puts the actions in a menu beside the tabs for a performance manager", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		await screen.findByRole("tab", { name: "Staff" });
		expect(screen.queryByRole("tab", { name: "Metrics" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Groups and metrics" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Create appraisal cycle" })).not.toBeInTheDocument();
		openMenu();
		const items = screen.getAllByRole("menuitem").map((item) => item.textContent);
		["Create appraisal cycle", "Metric scores", "Appraisal cycles", "Groups and metrics", "Close appraisal cycle"].forEach((label, i) => expect(items[i]).toMatch(new RegExp(`^${label}`)));
		expect(items).toHaveLength(5);
	});

	it("does not let a cycle with pending manager reviews be closed, from the menu or the cycles list", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([summary(openCycle, 4, 6)]);
		renderPage();
		await screen.findByText("Asha Nair");
		openMenu();
		const item = screen.getByRole("menuitem", { name: /^Close appraisal cycle/ });
		expect(item).toHaveAttribute("aria-disabled", "true");
		expect(item).toHaveTextContent("6 manager reviews pending");

		fireEvent.click(screen.getByRole("menuitem", { name: "Appraisal cycles" }));
		fireEvent.click(await screen.findByRole("button", { name: "Close cycle" }));
		expect(await screen.findByText(/6 manager reviews are still pending/)).toBeInTheDocument();
		expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Close cycle" })).not.toBeInTheDocument();
		expect(performanceApi.closeCycle).not.toHaveBeenCalled();
	});

	it("does not repeat review completion on Insights", async () => {
		grant("KPI_VIEW");
		renderPage();
		fireEvent.click(await screen.findByRole("tab", { name: "Insights" }));
		expect(await screen.findByText("Manager rating distribution")).toBeInTheDocument();
		expect(screen.queryByText("Review completion")).not.toBeInTheDocument();
	});

	it("shows search and filters as icons before the actions menu, and expands them on click", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		const searchIcon = await screen.findByRole("button", { name: "Search staff" });
		const filters = screen.getByRole("button", { name: "Filters" });
		const actions = screen.getByRole("button", { name: "Performance actions" });
		expect(searchIcon.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(filters.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(screen.queryByRole("textbox", { name: "Search staff" })).not.toBeInTheDocument();

		fireEvent.click(searchIcon);
		fireEvent.change(screen.getByRole("textbox", { name: "Search staff" }), { target: { value: "zzz" } });
		expect(screen.getByText("No staff match these filters.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
		expect(screen.getByText("Asha Nair")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(await screen.findByRole("dialog", { name: "Filters" })).toBeInTheDocument();
	});

	it("offers a view-only caller only the metric scores and the cycles list in the menu, and no settings", async () => {
		grant("KPI_VIEW");
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([]);
		renderPage();
		expect(await screen.findByText("No appraisal cycles yet")).toBeInTheDocument();
		expect(screen.queryByRole("tab", { name: "Metrics" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Create appraisal cycle" })).not.toBeInTheDocument();
		openMenu();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Metric scores", "Appraisal cycles"]);
		expect(screen.queryByRole("menuitem", { name: "Groups and metrics" })).not.toBeInTheDocument();
		expect(performanceApi.listGroups).not.toHaveBeenCalled();
	});

	it("opens the appraisal cycles from the menu instead of a tab", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		await screen.findByRole("tab", { name: "Staff" });
		expect(screen.queryByRole("tab", { name: "Appraisal cycles" })).not.toBeInTheDocument();
		openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Appraisal cycles" }));
		expect(await screen.findByRole("heading", { name: "Appraisal cycles" })).toBeInTheDocument();
		expect(screen.getByRole("table", { name: "Appraisal cycles" })).toBeInTheDocument();
		expect(screen.queryByRole("tab")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Back to staff" }));
		expect(await screen.findByRole("tab", { name: "Staff", selected: true })).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Appraisal cycles" })).not.toBeInTheDocument();
	});

	it("disables Create while a cycle is open and says which one to close", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		await screen.findByText("Appraisal 2026 · Open");
		openMenu();
		const create = screen.getByRole("menuitem", { name: /Create appraisal cycle/ });
		expect(create).toHaveAttribute("aria-disabled", "true");
		expect(within(create).getByText("Close Appraisal 2026 first")).toBeInTheDocument();
	});

	it("enables Create and offers no Close when every cycle is closed", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([summary(closedCycle, 0)]);
		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(closedCycle));
		renderPage();
		await screen.findByText(/ · Closed$/);
		openMenu();
		expect(screen.getByRole("menuitem", { name: /Create appraisal cycle/ })).not.toHaveAttribute("aria-disabled", "true");
		expect(screen.queryByRole("menuitem", { name: /Close appraisal cycle/ })).not.toBeInTheDocument();
	});

	it("shows the open status in the cycle picker, with no page header or score explanation", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		expect(await screen.findByText("Appraisal 2026 · Open")).toBeInTheDocument();
		expect(await screen.findByText("Average performance")).toBeInTheDocument();
		expect(screen.queryByText("Performance")).not.toBeInTheDocument();
		expect(screen.queryByText(/Manage staff appraisals/)).not.toBeInTheDocument();
		expect(screen.queryByText(/Review period/)).not.toBeInTheDocument();
		expect(screen.queryByText(/mean overall score/)).not.toBeInTheDocument();
	});

	it("closes the open cycle from the menu once no manager review is pending in any campus", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		vi.mocked(performanceApi.closeCycle).mockResolvedValue({ ...openCycle, status: "CLOSED" });
		renderPage();
		await screen.findByText("Asha Nair");
		openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: /^Close appraisal cycle/ }));
		const dialog = await screen.findByRole("dialog", { name: `Close ${openCycle.name}?` });
		const confirm = within(dialog).getByRole("button", { name: "Close cycle" });
		await waitFor(() => expect(confirm).toBeEnabled());
		// The blocking count is read again without a campus filter.
		expect(performanceApi.listCycleSummaries).toHaveBeenCalledWith();
		fireEvent.click(confirm);
		await waitFor(() => expect(performanceApi.closeCycle).toHaveBeenCalledWith(3));
	});

	it("passes the top-bar campus to the data calls and reloads when it changes", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		setSelectedCampusId(7);
		renderPage();
		expect(await screen.findByText("Asha Nair")).toBeInTheDocument();
		expect(performanceApi.listCycleSummaries).toHaveBeenCalledWith(7);
		expect(performanceApi.getCycleOverview).toHaveBeenCalledWith(3, 7);

		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(openCycle, "Ravi Kumar"));
		act(() => setSelectedCampusId(8));
		expect(screen.queryByText("Asha Nair")).not.toBeInTheDocument();
		expect(await screen.findByText("Ravi Kumar")).toBeInTheDocument();
		expect(performanceApi.getCycleOverview).toHaveBeenLastCalledWith(3, 8);
	});

	it("shows the scorecard dates in the toolbar before the actions menu, starting at the cycle's dates, and reloads on a change", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Performance actions" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Metric scores" }));
		const from = await screen.findByLabelText("From");
		expect(from).toHaveValue("2026-12-15");
		expect(screen.getByLabelText("To")).toHaveValue("2027-03-31");
		const to = screen.getByLabelText("To");
		const actions = screen.getByRole("button", { name: "Performance actions" });
		expect(screen.getByRole("heading", { name: "Metric scores" }).compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(to.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		fireEvent.change(from, { target: { value: "2026-01-05" } });
		await waitFor(() => expect(performanceApi.getScorecard).toHaveBeenLastCalledWith("2026-01-05", expect.any(String), null));
		fireEvent.click(screen.getByRole("button", { name: "Back to staff" }));
		expect(screen.queryByLabelText("From")).not.toBeInTheDocument();
		expect(await screen.findByRole("button", { name: "Search staff" })).toBeInTheDocument();
	});

	it("passes the campus to the scorecard and reloads it when the campus changes", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		setSelectedCampusId(7);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Performance actions" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Metric scores" }));
		await waitFor(() => expect(performanceApi.getScorecard).toHaveBeenCalledWith(expect.any(String), expect.any(String), 7));
		act(() => setSelectedCampusId(null));
		await waitFor(() => expect(performanceApi.getScorecard).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), null));
	});

	it("ignores a late response for an earlier campus", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		setSelectedCampusId(7);
		let releaseOld: (value: Awaited<ReturnType<typeof performanceApi.getCycleOverview>>) => void = () => {};
		vi.mocked(performanceApi.getCycleOverview).mockImplementationOnce(() => new Promise((resolve) => { releaseOld = resolve; }));
		renderPage();
		await waitFor(() => expect(performanceApi.getCycleOverview).toHaveBeenCalledWith(3, 7));
		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(openCycle, "Ravi Kumar"));
		act(() => setSelectedCampusId(8));
		expect(await screen.findByText("Ravi Kumar")).toBeInTheDocument();
		await act(async () => releaseOld(overviewFor(openCycle, "Asha Nair")));
		expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
		expect(screen.queryByText("Asha Nair")).not.toBeInTheDocument();
	});
});

describe("Appraisal cycle stepper", () => {
	const group = (over: Record<string, unknown> = {}) => ({
		id: 1, name: "All staff", isDefault: true, designations: [], minScore: 80, minMetrics: 3, requireManagerRating: true, raisePercent: 5,
		metrics: [metric("A", true, 40), metric("B", false, 10)], staffCount: 4, ...over,
	});

	beforeEach(() => {
		setSelectedCampusId(null);
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([summary(closedCycle, 0)]);
		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(closedCycle));
		vi.mocked(performanceApi.listGroups).mockResolvedValue([group()] as never);
		grant("KPI_VIEW", "KPI_MANAGE");
	});

	async function openStepper() {
		render(<MemoryRouter><PerformancePage /></MemoryRouter>);
		fireEvent.click(await screen.findByRole("button", { name: "Performance actions" }));
		fireEvent.click(screen.getByRole("menuitem", { name: /Create appraisal cycle/ }));
		await screen.findByRole("dialog", { name: "Create appraisal cycle" });
	}

	function fillDates() {
		fireEvent.change(screen.getByLabelText(/Cycle name/), { target: { value: "Term 2" } });
		fireEvent.change(screen.getByLabelText(/Review period starts/), { target: { value: "2027-04-01" } });
		fireEvent.change(screen.getByLabelText(/Review period ends/), { target: { value: "2027-06-30" } });
	}

	it("moves dates, metrics, eligibility and creates the cycle once", async () => {
		vi.mocked(performanceApi.createCycle).mockResolvedValue({ ...openCycle, id: 8, name: "Term 2" });
		await openStepper();
		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
		fillDates();
		fireEvent.click(screen.getByRole("button", { name: "Next" }));

		expect(await screen.findByText(/Metric A/)).toBeInTheDocument();
		expect(screen.getByText(/shared by every cycle/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Create cycle" })).not.toBeInTheDocument();
		expect(performanceApi.createCycle).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Next" }));

		expect(await screen.findByText(/Score of 80% or more, scores on at least 3 metrics, manager rating needed/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Create cycle" }));
		await waitFor(() => expect(performanceApi.createCycle).toHaveBeenCalledTimes(1));
		expect(performanceApi.createCycle).toHaveBeenCalledWith({ name: "Term 2", startDate: "2027-04-01", endDate: "2027-06-30" });
	});

	it("warns, without blocking, when no group tracks a metric", async () => {
		vi.mocked(performanceApi.listGroups).mockResolvedValue([group({ metrics: [metric("A", false, 40)] })] as never);
		await openStepper();
		fillDates();
		fireEvent.click(screen.getByRole("button", { name: "Next" }));
		expect(await screen.findByText(/No group tracks a metric yet/)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
	});
});

describe("Groups and metrics, opened from the actions menu", () => {
	beforeEach(() => {
		setSelectedCampusId(null);
		vi.mocked(performanceApi.listCycleSummaries).mockResolvedValue([summary(openCycle)]);
		vi.mocked(performanceApi.getCycleOverview).mockResolvedValue(overviewFor(openCycle));
	});

	it("opens for a manager only after a click on the menu item", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		render(<MemoryRouter><PerformancePage /></MemoryRouter>);
		await screen.findByRole("tab", { name: "Staff" });
		expect(performanceApi.listGroups).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Performance actions" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Groups and metrics" }));
		expect(await screen.findByRole("heading", { name: "Groups and metrics" })).toBeInTheDocument();
		expect(screen.queryByRole("tab")).not.toBeInTheDocument();
		await waitFor(() => expect(performanceApi.listGroups).toHaveBeenCalledWith(null));
	});

	it("offers Add group in the menu on this page only, and no staff view setting", async () => {
		grant("KPI_VIEW", "KPI_MANAGE");
		vi.mocked(performanceApi.listGroups).mockResolvedValue([]);
		render(<MemoryRouter><PerformancePage /></MemoryRouter>);
		await screen.findByRole("tab", { name: "Staff" });
		const openMenu = async () => {
			await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
			fireEvent.click(screen.getByRole("button", { name: "Performance actions" }));
		};

		await openMenu();
		expect(screen.queryByRole("menuitem", { name: "Add group" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: "Groups and metrics" }));
		await screen.findByRole("table", { name: "Groups" });
		expect(screen.queryByRole("button", { name: "Add group" })).not.toBeInTheDocument();

		await openMenu();
		expect(screen.queryByText(/^Staff can see their own/)).not.toBeInTheDocument();
		fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

		await openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Appraisal cycles" }));
		await screen.findByRole("heading", { name: "Appraisal cycles" });
		await openMenu();
		expect(screen.queryByRole("menuitem", { name: "Add group" })).not.toBeInTheDocument();
	});

	it("opens groups from ?tab=groups for a manager, and Staff for anyone else", async () => {
		vi.mocked(performanceApi.listGroups).mockResolvedValue([]);
		grant("KPI_VIEW", "KPI_MANAGE");
		const manager = render(<MemoryRouter initialEntries={["/performance?tab=groups"]}><PerformancePage /></MemoryRouter>);
		expect(await screen.findByRole("heading", { name: "Groups and metrics" })).toBeInTheDocument();
		manager.unmount();
		grant("KPI_VIEW");
		render(<MemoryRouter initialEntries={["/performance?tab=groups"]}><PerformancePage /></MemoryRouter>);
		expect(await screen.findByRole("tab", { name: "Staff", selected: true })).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Groups and metrics" })).not.toBeInTheDocument();
	});

	it("lands an old ?tab=scorecard link on Staff", async () => {
		grant("KPI_VIEW");
		render(<MemoryRouter initialEntries={["/performance?tab=scorecard"]}><PerformancePage /></MemoryRouter>);
		expect(await screen.findByRole("tab", { name: "Staff", selected: true })).toBeInTheDocument();
		expect(await screen.findByRole("table", { name: "Staff performance" })).toBeInTheDocument();
	});
});

describe("StaffAppraisalPage RBAC (KPI_REVIEW / KPI_MANAGE)", () => {
	function renderPage() {
		render(
			<MemoryRouter initialEntries={["/performance/staff/9?cycle=3"]}>
				<Routes>
					<Route path="/performance/staff/:personId" element={<StaffAppraisalPage />} />
				</Routes>
			</MemoryRouter>,
		);
	}

	it("shows Rate now, Add goal and Close cycle to a reviewer who is also a manager", async () => {
		grant("KPI_VIEW", "KPI_REVIEW", "KPI_MANAGE");
		renderPage();
		expect(await screen.findByRole("button", { name: "Rate now" })).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: "Add goal" }).length).toBeGreaterThan(0);
		expect(screen.getByText("In progress")).toBeInTheDocument();
		// The cycle is chosen on the Performance page, not here.
		expect(screen.queryByRole("combobox", { name: "Appraisal cycle" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Close cycle" })).toBeInTheDocument();
	});

	it("shows a saved rating as text and opens the form only through Edit", async () => {
		grant("KPI_VIEW", "KPI_REVIEW");
		const base = await performanceApi.getAppraisal(3, 9);
		const rated = (comment: string) => ({ ...base, feedback: [{ id: 1, source: "MANAGER" as const, reviewerName: "Kiran", rating: 3, comment, mine: true, updatedAt: "2026-02-01T10:00:00Z" }] });
		vi.mocked(performanceApi.getAppraisal).mockResolvedValueOnce(base);
		vi.mocked(performanceApi.giveFeedback).mockResolvedValue(undefined as never);
		renderPage();

		// No rating yet: only the add button, until it opens the form. Cancel closes it again.
		fireEvent.click(await screen.findByRole("button", { name: "Add review" }));
		expect(screen.queryByRole("button", { name: "Add review" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByLabelText("Comments")).not.toBeInTheDocument();

		// The first rating's form gives way to the saved text.
		fireEvent.click(screen.getByRole("button", { name: "Add review" }));
		fireEvent.click(screen.getByRole("radio", { name: "3 Stars" }));
		fireEvent.change(screen.getByLabelText("Comments"), { target: { value: "Good work" } });
		vi.mocked(performanceApi.getAppraisal).mockResolvedValueOnce(rated("Good work"));
		fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
		expect(await screen.findByRole("button", { name: "Edit your rating" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add review" })).not.toBeInTheDocument();
		expect(screen.getByText("Good work")).toBeInTheDocument();
		expect(screen.queryByLabelText("Comments")).not.toBeInTheDocument();

		// Cancel keeps the saved comment.
		fireEvent.click(screen.getByRole("button", { name: "Edit your rating" }));
		fireEvent.change(screen.getByLabelText("Comments"), { target: { value: "Changed my mind" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("Good work")).toBeInTheDocument();
		expect(performanceApi.giveFeedback).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole("button", { name: "Edit your rating" }));
		expect(screen.getByLabelText("Comments")).toHaveValue("Good work");
		fireEvent.change(screen.getByLabelText("Comments"), { target: { value: "Great work" } });
		vi.mocked(performanceApi.getAppraisal).mockResolvedValueOnce(rated("Great work"));
		fireEvent.click(screen.getByRole("button", { name: "Update rating" }));
		await waitFor(() => expect(screen.queryByLabelText("Comments")).not.toBeInTheDocument());
		expect(screen.getByText("Great work")).toBeInTheDocument();
		expect(performanceApi.giveFeedback).toHaveBeenLastCalledWith(3, 9, { source: "MANAGER", rating: 3, comment: "Great work" });
	});

	it("hides every review and management action for a view-only caller", async () => {
		grant("KPI_VIEW");
		renderPage();
		expect(await screen.findByText("Review workflow")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Rate now" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add review" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add goal" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Close cycle" })).not.toBeInTheDocument();
	});
});
