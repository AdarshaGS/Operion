import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../api/performance", () => ({ getMyScorecard: vi.fn(async () => Promise.reject(new Error("off"))) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: () => false }) }));
vi.mock("./useLearningScope", () => ({ useLearningScope: () => ({ scope: { manager: false, reviewer: false, sections: [], subjects: [], quizzesEnabled: true, leaderboardsEnabled: true, overviewVisible: false }, error: null }) }));
vi.mock("./AnswerSheetsPanel", () => ({ AnswerSheetsPanel: () => null }));
vi.mock("./HomeworkPanel", () => ({ HomeworkPanel: () => null }));
vi.mock("./LeaderboardPanel", () => ({ LeaderboardPanel: () => null }));
vi.mock("./LessonPlansPanel", () => ({ LessonPlansPanel: () => null }));
vi.mock("./MaterialsPanel", () => ({ MaterialsPanel: () => null }));
vi.mock("./QuizzesPanel", () => ({ QuizzesPanel: () => null }));
vi.mock("../performance/MyPerformancePanel", () => ({ MyPerformancePanel: () => null }));

import { LearningPage } from "./LearningPage";

function renderAt(path: string) {
	render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/portal/teaching" element={<LearningPage />} />
				<Route path="/learning" element={<LearningPage />} />
				<Route path="/portal/teacher" element={<div>TEACHER PARENT</div>} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("LearningPage back", () => {
	it("goes to the teacher dashboard from the portal mount", async () => {
		renderAt("/portal/teaching");
		fireEvent.click(await screen.findByRole("button", { name: "Back to teacher dashboard" }));
		expect(await screen.findByText("TEACHER PARENT")).toBeInTheDocument();
	});

	it("has no back arrow on the top-level /learning page", async () => {
		renderAt("/learning");
		expect(await screen.findByRole("tab", { name: "Homework" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
	});
});
