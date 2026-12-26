import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../api/academicSetupStatus", () => ({
	getAcademicSetupStatus: vi.fn(async () => ({ academicYearCurrent: true, gradeLevelExists: true, classesAndSectionsReady: true })),
}));
vi.mock("../../api/academicYears", () => ({ listAcademicYears: vi.fn(async () => []) }));
vi.mock("../../api/gradeLevels", () => ({ listGradeLevels: vi.fn(async () => []) }));
vi.mock("../../api/subjects", () => ({ listSubjects: vi.fn(async () => []) }));
vi.mock("../settings/AcademicYearsPanel", () => ({ AcademicYearsPanel: () => null }));
vi.mock("../settings/SchoolTemplatePanel", () => ({ SchoolTemplatePanel: () => null }));
vi.mock("./GradeLevelsPanel", () => ({ GradeLevelsPanel: () => null }));
vi.mock("./SchoolClassesPanel", () => ({ SchoolClassesPanel: () => null }));
vi.mock("./SubjectsPanel", () => ({ SubjectsPanel: () => null }));

import { FROM_DASHBOARD_STATE } from "../../utils/useBackTarget";
import { AcademicSetupPage } from "./AcademicSetupPage";

function renderAt(state?: object) {
	render(
		<MemoryRouter initialEntries={[{ pathname: "/academics/setup", state }]}>
			<Routes>
				<Route path="/academics/setup" element={<AcademicSetupPage />} />
				<Route path="/academics" element={<div>ACADEMICS PARENT</div>} />
				<Route path="/dashboard" element={<div>DASHBOARD PARENT</div>} />
				<Route path="/settings/academic-years" element={<div>YEARS PARENT</div>} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("AcademicSetupPage back", () => {
	it("defaults to /academics", () => {
		renderAt();
		fireEvent.click(screen.getByRole("button", { name: "Back to academics" }));
		expect(screen.getByText("ACADEMICS PARENT")).toBeInTheDocument();
	});

	it("returns to the dashboard when opened from the setup card", () => {
		renderAt(FROM_DASHBOARD_STATE);
		fireEvent.click(screen.getByRole("button", { name: "Back to dashboard" }));
		expect(screen.getByText("DASHBOARD PARENT")).toBeInTheDocument();
	});

	it("returns to the page named by the opener (new-year dialog, admission redirect)", () => {
		renderAt({ backTo: "/settings/academic-years" });
		fireEvent.click(screen.getByRole("button", { name: "Back to previous page" }));
		expect(screen.getByText("YEARS PARENT")).toBeInTheDocument();
	});
});
