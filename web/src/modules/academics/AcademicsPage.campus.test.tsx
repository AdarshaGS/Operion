import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { resolveTab } from "./academicsTabs";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const CLASSES = [
	{ id: 1, academicYearId: 1, campusId: 1, campusName: "Main Campus", gradeLevelId: 1, displayName: null, status: "ACTIVE" },
	{ id: 2, academicYearId: 1, campusId: 2, campusName: "Peresandra Branch", gradeLevelId: 1, displayName: null, status: "ACTIVE" },
];

vi.mock("../../api/schoolClasses", () => ({
	listSchoolClasses: vi.fn(async () => CLASSES),
	changeSchoolClassStatus: vi.fn(),
	createSchoolClass: vi.fn(),
	updateSchoolClassDisplayName: vi.fn(),
}));
vi.mock("../../api/gradeLevels", () => ({
	listGradeLevels: vi.fn(async () => [{ id: 1, name: "LKG", sequence: 1 }]),
}));
vi.mock("../../api/campuses", () => ({
	listCampuses: vi.fn(async () => [
		{ id: 1, name: "Main Campus" },
		{ id: 2, name: "Peresandra Branch" },
	]),
}));
vi.mock("../../api/sections", () => ({
	listSections: vi.fn(async (classId: number) => [{ id: classId * 10, schoolClassId: classId, name: "A", capacity: null, room: null, status: "ACTIVE" }]),
}));
vi.mock("../../api/timetable", () => ({
	listUncoveredSlots: vi.fn(async () => [{}, {}, {}]),
}));
vi.mock("./SectionTimetablePanel", () => ({
	SectionTimetablePanel: ({ sectionId }: { sectionId: number }) => <div data-testid="timetable-panel">section {sectionId}</div>,
}));
vi.mock("./UncoveredPeriodsPanel", () => ({ UncoveredPeriodsPanel: () => <div data-testid="uncovered-panel" /> }));
vi.mock("./SubstitutionsPanel", () => ({ SubstitutionsPanel: () => <div data-testid="substitutions-panel" /> }));
vi.mock("./GradeLevelsPanel", () => ({ GradeLevelsPanel: () => <div data-testid="grade-levels-panel" /> }));
vi.mock("./SubjectsPanel", () => ({ SubjectsPanel: () => <div data-testid="subjects-panel" /> }));
vi.mock("./PeriodsPanel", () => ({ PeriodsPanel: () => <div data-testid="periods-panel" /> }));
vi.mock("./RoomsPanel", () => ({ RoomsPanel: () => <div data-testid="rooms-panel" /> }));
vi.mock("./SchoolClassesPanel", () => ({ SchoolClassesPanel: () => <div data-testid="classes-panel" /> }));

import { AcademicsPage } from "./AcademicsPage";

function Location() {
	return <div data-testid="location">{useLocation().search}</div>;
}

function renderAt(url: string) {
	return render(
		<MemoryRouter initialEntries={[url]}>
			<AcademicsPage />
			<Location />
		</MemoryRouter>,
	);
}

function grant(canViewTimetable: boolean) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (p: string) => canViewTimetable || p !== "TIMETABLE_VIEW",
		hasAnyPermission: (...p: string[]) => canViewTimetable || !p.flat().includes("TIMETABLE_VIEW"),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	grant(true);
	act(() => setSelectedCampusId(null));
});

const search = () => screen.getByTestId("location").textContent;

describe("AcademicsPage tabs", () => {
	it("opens on Classes and does not rewrite a bare /academics", async () => {
		renderAt("/academics");
		expect(await screen.findByTestId("classes-panel")).toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "Classes", selected: true })).toBeInTheDocument();
		expect(search()).toBe("");
	});

	it.each(["sections", "classOfferings", "teacherAssignments"])("redirects legacy ?tab=%s to Classes", async (legacy) => {
		renderAt(`/academics?tab=${legacy}`);
		await waitFor(() => expect(search()).toBe("?tab=classes"));
		expect(screen.getByTestId("classes-panel")).toBeInTheDocument();
	});

	it("redirects ?tab=substitutions to Cover > Substitutions and keeps teacher/from/to", async () => {
		renderAt("/academics?tab=substitutions&teacher=7&from=2026-11-16&to=2026-11-17");
		await waitFor(() => expect(search()).toBe("?tab=cover&cover=substitutions&teacher=7&from=2026-11-16&to=2026-11-17"));
		expect(screen.getByTestId("substitutions-panel")).toBeInTheDocument();
	});

	it("redirects ?tab=uncovered to Cover > Needs cover, with the count badge", async () => {
		renderAt("/academics?tab=uncovered");
		await waitFor(() => expect(search()).toBe("?tab=cover&cover=uncovered"));
		expect(screen.getByTestId("uncovered-panel")).toBeInTheDocument();
		expect(await screen.findByRole("tab", { name: "Needs cover (3)" })).toBeInTheDocument();
	});

	it("without TIMETABLE_VIEW there is no Needs cover tab and ?tab=uncovered lands on Substitutions", async () => {
		grant(false);
		renderAt("/academics?tab=uncovered");
		await waitFor(() => expect(search()).toBe("?tab=cover&cover=substitutions"));
		expect(screen.getByTestId("substitutions-panel")).toBeInTheDocument();
		expect(screen.queryByRole("tab", { name: /Needs cover/ })).not.toBeInTheDocument();
	});

	it.each([
		["gradeLevels", "grade-levels-panel"],
		["subjects", "subjects-panel"],
		["periods", "periods-panel"],
		["rooms", "rooms-panel"],
	])("shows ?tab=%s under More", (tab, panel) => {
		renderAt(`/academics?tab=${tab}`);
		expect(screen.getByRole("tab", { name: "More", selected: true })).toBeInTheDocument();
		expect(screen.getByTestId(panel)).toBeInTheDocument();
	});

	it("writes ?tab= when switching tabs", async () => {
		renderAt("/academics");
		fireEvent.click(screen.getByRole("tab", { name: "More" }));
		expect(search()).toBe("?tab=gradeLevels");
		fireEvent.click(screen.getByRole("tab", { name: "Rooms" }));
		expect(search()).toBe("?tab=rooms");
		fireEvent.click(screen.getByRole("tab", { name: "Timetable" }));
		expect(search()).toBe("?tab=timetable");
		fireEvent.click(screen.getByRole("button", { name: "Cover" }));
		expect(search()).toBe("?tab=cover");
		fireEvent.click(await screen.findByRole("tab", { name: "Substitutions" }));
		expect(search()).toBe("?tab=cover&cover=substitutions");
	});
});

describe("resolveTab", () => {
	const p = (q: string) => new URLSearchParams(q);

	it("defaults to classes for no or unknown tab, without a redirect", () => {
		expect(resolveTab(p(""), true)).toEqual({ tab: "classes", group: "classes" });
		expect(resolveTab(p("tab=nonsense"), true)).toEqual({ tab: "classes", group: "classes" });
		expect(resolveTab(p("tab=toString"), true).tab).toBe("classes");
	});

	it("groups the current tabs", () => {
		expect(resolveTab(p("tab=cover"), true).group).toBe("timetable");
		expect(resolveTab(p("tab=timetable"), true).group).toBe("timetable");
		expect(resolveTab(p("tab=rooms"), true).group).toBe("more");
	});

	it("maps legacy tabs", () => {
		expect(resolveTab(p("tab=sections"), true).redirect?.toString()).toBe("tab=classes");
		expect(resolveTab(p("tab=substitutions&teacher=1&from=a&to=b"), true).redirect?.toString()).toBe("tab=cover&cover=substitutions&teacher=1&from=a&to=b");
		expect(resolveTab(p("tab=uncovered"), true).redirect?.toString()).toBe("tab=cover&cover=uncovered");
		expect(resolveTab(p("tab=uncovered"), false).redirect?.toString()).toBe("tab=cover&cover=substitutions");
	});
});

describe("AcademicsPage campus scope", () => {
	it("limits the Timetable class picker to the picked campus and resets its pick on a switch", async () => {
		renderAt("/academics?tab=timetable");
		const picker = await screen.findByRole("combobox", { name: "Class" });
		await waitFor(() => expect(picker).toHaveTextContent("LKG - Main Campus"));

		act(() => setSelectedCampusId(2));
		await waitFor(() => expect(picker).toHaveTextContent("LKG - Peresandra Branch"));
		await waitFor(() => expect(screen.getByTestId("timetable-panel")).toHaveTextContent("section 20"));

		fireEvent.mouseDown(picker);
		expect(within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent)).toEqual(["LKG - Peresandra Branch"]);
	});
});
