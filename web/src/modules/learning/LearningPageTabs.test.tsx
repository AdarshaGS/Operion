import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ scope: {} as Record<string, unknown> }));

vi.mock("../../api/performance", () => ({ getMyScorecard: vi.fn(async () => Promise.reject(new Error("off"))) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: () => false }) }));
vi.mock("./useLearningScope", () => ({ useLearningScope: () => ({ scope: state.scope, error: null }) }));
vi.mock("./AnswerSheetsPanel", () => ({ AnswerSheetsPanel: () => null }));
vi.mock("./DiaryPanel", () => ({ DiaryPanel: () => null }));
vi.mock("./LearningOverviewPanel", () => ({ LearningOverviewPanel: () => null }));
vi.mock("./SyllabusPanel", () => ({ SyllabusPanel: () => null }));
vi.mock("./HomeworkPanel", () => ({ HomeworkPanel: () => null }));
vi.mock("./LeaderboardPanel", () => ({ LeaderboardPanel: () => null }));
vi.mock("./LessonPlansPanel", () => ({ LessonPlansPanel: () => null }));
vi.mock("./MaterialsPanel", () => ({ MaterialsPanel: () => null }));
vi.mock("./QuizzesPanel", () => ({ QuizzesPanel: () => null }));
vi.mock("../performance/MyPerformancePanel", () => ({ MyPerformancePanel: () => null }));

import { LearningPage } from "./LearningPage";

const base = { manager: false, reviewer: false, sections: [], subjects: [], overviewVisible: false };

function renderPage() {
	render(
		<MemoryRouter>
			<LearningPage />
		</MemoryRouter>,
	);
}

describe("LearningPage optional tabs", () => {
	it("hides Quizzes and Leaderboards when they are switched off", async () => {
		state.scope = { ...base, quizzesEnabled: false, leaderboardsEnabled: false };
		renderPage();
		expect(await screen.findByRole("tab", { name: "Homework" })).toBeInTheDocument();
		expect(screen.queryByRole("tab", { name: "Quizzes" })).toBeNull();
		expect(screen.queryByRole("tab", { name: "Leaderboards" })).toBeNull();
	});

	it("shows them when they are switched on", async () => {
		state.scope = { ...base, quizzesEnabled: true, leaderboardsEnabled: true };
		renderPage();
		expect(await screen.findByRole("tab", { name: "Quizzes" })).toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "Leaderboards" })).toBeInTheDocument();
	});

	it("opens on Overview when it is visible, and on Homework otherwise", async () => {
		state.scope = { ...base, quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: true };
		renderPage();
		expect(await screen.findByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
		cleanup();
		state.scope = { ...base, quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: false };
		renderPage();
		expect(await screen.findByRole("tab", { name: "Homework" })).toHaveAttribute("aria-selected", "true");
		expect(screen.queryByRole("tab", { name: "Overview" })).toBeNull();
	});

	it("keeps a tab the user picked", async () => {
		state.scope = { ...base, quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: true };
		renderPage();
		fireEvent.click(await screen.findByRole("tab", { name: "Diary" }));
		expect(screen.getByRole("tab", { name: "Diary" })).toHaveAttribute("aria-selected", "true");
	});
});
