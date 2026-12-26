import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const CLASSES = [
	{ id: 1, academicYearId: 1, campusId: 1, campusName: "Main Campus", gradeLevelId: 1, displayName: "LKG Main", status: "ACTIVE" },
	{ id: 2, academicYearId: 1, campusId: 2, campusName: "Branch", gradeLevelId: 1, displayName: "LKG Branch", status: "ACTIVE" },
];

vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn(async () => CLASSES) }));
vi.mock("../../api/academicYears", () => ({ listAcademicYears: vi.fn(async () => [{ id: 1, name: "2026-27" }]) }));
vi.mock("./useClassSummaries", () => ({ useClassSummaries: () => new Map() }));
vi.mock("./ClassSubjectsPanel", () => ({ ClassSubjectsPanel: () => <div>ClassSubjectsPanel</div> }));
vi.mock("./SectionsPanel", () => ({ SectionsPanel: () => <div>SectionsPanel</div> }));
vi.mock("./SectionScopedPicker", () => ({ SectionScopedPicker: () => <div>SectionScopedPicker</div> }));
vi.mock("./TeacherAssignmentsPanel", () => ({ TeacherAssignmentsPanel: () => null }));
vi.mock("./classLabel", () => ({
	useClassLabel: () => (c: { displayName: string | null }) => c.displayName ?? "Class",
}));

import { SchoolClassSectionsPage } from "./SchoolClassSectionsPage";

beforeEach(() => {
	act(() => setSelectedCampusId(null));
});

describe("SchoolClassSectionsPage campus scope", () => {
	it("still opens a deep-linked class that belongs to another campus (display only, never filtered)", async () => {
		act(() => setSelectedCampusId(1));
		render(
			<MemoryRouter initialEntries={["/academics/classes/2"]}>
				<Routes>
					<Route path="/academics/classes/:classId" element={<SchoolClassSectionsPage />} />
				</Routes>
			</MemoryRouter>,
		);
		await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("LKG Branch"));
	});

	function renderAt(url: string) {
		render(
			<MemoryRouter initialEntries={[url]}>
				<Routes>
					<Route path="/academics/classes/:classId" element={<SchoolClassSectionsPage />} />
				</Routes>
			</MemoryRouter>,
		);
	}

	it("defaults to the overview, showing the campus and academic year, not the panels", async () => {
		renderAt("/academics/classes/1");
		expect(await screen.findByText("2026-27")).toBeInTheDocument();
		expect(screen.getByText("Main Campus")).toBeInTheDocument();
		expect(screen.queryByText("SectionsPanel")).not.toBeInTheDocument();
		expect(screen.queryByText("ClassSubjectsPanel")).not.toBeInTheDocument();
	});

	it("an unknown tab falls back to the overview", async () => {
		renderAt("/academics/classes/1?tab=bogus");
		expect(await screen.findByText("2026-27")).toBeInTheDocument();
	});

	it("each sub-tab renders its panel", async () => {
		renderAt("/academics/classes/1");
		fireEvent.click(screen.getByRole("tab", { name: "Sections" }));
		expect(await screen.findByText("SectionsPanel")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Subjects & Teachers" }));
		expect(await screen.findByText("ClassSubjectsPanel")).toBeInTheDocument();
		expect(screen.getByText("SectionScopedPicker")).toBeInTheDocument();
	});

	it("?tab=subjects deep link opens Subjects & Teachers", async () => {
		renderAt("/academics/classes/1?tab=subjects");
		expect(await screen.findByText("ClassSubjectsPanel")).toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "Subjects & Teachers" })).toHaveAttribute("aria-selected", "true");
	});
});
