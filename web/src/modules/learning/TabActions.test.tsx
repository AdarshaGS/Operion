import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { LearningScope } from "../../api/learning";

const scope: LearningScope = {
	manager: true, reviewer: false, subjects: [{ id: 1, name: "Maths" }], quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: false,
	sections: [{ sectionId: 1, campusId: 1, classId: 1, className: "Grade 5", sectionName: "A", writableSubjectIds: [1] }],
};

vi.mock("../../api/performance", () => ({ getMyScorecard: vi.fn(async () => Promise.reject(new Error("off"))) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: () => false }) }));
vi.mock("./useLearningScope", () => ({ useLearningScope: () => ({ scope, error: null }) }));
vi.mock("../../api/learning", async (original) => ({ ...(await original<object>()), listHomework: vi.fn(async () => []) }));

import { LearningPage } from "./LearningPage";

describe("Learning tab row", () => {
	it("holds the open tab's filter and button, with no second Homework heading", async () => {
		render(<MemoryRouter><LearningPage /></MemoryRouter>);
		const assign = await screen.findByRole("button", { name: "Assign" });
		const row = screen.getByRole("tablist").closest(".MuiTabs-root")!.parentElement as HTMLElement;
		expect(row).toContainElement(assign);
		expect(within(row).getByRole("combobox", { name: "Section" })).toBeInTheDocument();
		expect(await screen.findByText("No homework yet.")).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Homework" })).not.toBeInTheDocument();
	});
});
