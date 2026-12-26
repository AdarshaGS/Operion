import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { HrPage } from "./HrPage";

vi.mock("./StaffProfilesPanel", () => ({ StaffProfilesPanel: () => <div>staff-panel</div> }));
vi.mock("./LeaveTypesPanel", () => ({ LeaveTypesPanel: () => <div>leave-types-panel</div> }));
vi.mock("./JobApplicationsPanel", () => ({ JobApplicationsPanel: () => <div>applications-panel</div> }));
vi.mock("./LeaveRequestsInboxPanel", async () => {
	const { useEffect } = await import("react");
	return {
		LeaveRequestsInboxPanel: ({ onPendingCount }: { onPendingCount?: (n: number) => void }) => {
			useEffect(() => onPendingCount?.(3), [onPendingCount]);
			return <div>leave-panel</div>;
		},
	};
});

vi.mock("../../api/departments", () => ({ listDepartments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/leaveBalances", async (orig) => ({
	...(await orig<typeof import("../../api/leaveBalances")>()),
	getLeaveBalanceOverview: vi.fn().mockResolvedValue({ academicYearId: 2, leaveTypes: [], staff: [] }),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		session: { organisationSlug: "acme" },
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function Search() {
	return <div data-testid="search">{useLocation().search}</div>;
}

function renderAt(url: string) {
	return render(
		<MemoryRouter initialEntries={[url]}>
			<HrPage />
			<Search />
		</MemoryRouter>,
	);
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("HrPage tabs", () => {
	it("defaults to the Staff tab", () => {
		grant("HR_VIEW", "HR_RECRUITMENT_MANAGE");
		renderAt("/hr");
		expect(screen.getByText("staff-panel")).toBeInTheDocument();
		expect(screen.queryByText("leave-types-panel")).not.toBeInTheDocument();
	});

	it("opens the leave tab from ?tab=leave and shows the pending count", () => {
		grant("HR_VIEW");
		renderAt("/hr?tab=leave");
		expect(screen.getByText("leave-panel")).toBeVisible();
		expect(screen.queryByText("staff-panel")).not.toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "Leave requests (3 pending)" })).toBeInTheDocument();
	});

	it("shows search, filters and the menu on the tab row only while Leave balances is open", async () => {
		grant("HR_VIEW", "HR_LEAVE_MANAGE");
		renderAt("/hr?tab=balances");
		const tabRow = within(screen.getByRole("tablist").closest(".MuiTabs-root")!.parentElement!);
		expect(await tabRow.findByRole("button", { name: "Search name or code" })).toBeInTheDocument();
		expect(tabRow.getByRole("button", { name: "Filters" })).toBeInTheDocument();
		expect(tabRow.getByRole("button", { name: "Leave balance actions" })).toBeInTheDocument();
		expect(await screen.findByText("No staff to show.")).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Leave balances" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Staff" }));
		expect(screen.queryByRole("button", { name: "Leave balance actions" })).not.toBeInTheDocument();
	});

	it("keeps the selected tab in the URL", () => {
		grant("HR_VIEW");
		renderAt("/hr");
		fireEvent.click(screen.getByRole("tab", { name: "HR settings" }));
		expect(screen.getByTestId("search")).toHaveTextContent("?tab=settings");
		expect(screen.getByText("leave-types-panel")).toBeInTheDocument();
	});

	it("hides Recruitment without HR_RECRUITMENT_MANAGE and falls back to Staff", () => {
		grant("HR_VIEW");
		renderAt("/hr?tab=recruitment");
		expect(screen.queryByRole("tab", { name: "Recruitment" })).not.toBeInTheDocument();
		expect(screen.getByText("staff-panel")).toBeInTheDocument();
	});

	it("shows the careers URL with Copy and Open on the recruitment tab", () => {
		grant("HR_VIEW", "HR_RECRUITMENT_MANAGE");
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
		renderAt("/hr?tab=recruitment");
		const url = `${window.location.origin}/careers?org=acme`;
		expect(screen.getByText("Candidates apply on your careers page")).toBeInTheDocument();
		expect(screen.getByText(url)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/careers?org=acme");
		fireEvent.click(screen.getByRole("button", { name: "Copy" }));
		expect(writeText).toHaveBeenCalledWith(url);
		expect(screen.getByText("applications-panel")).toBeInTheDocument();
	});
});
