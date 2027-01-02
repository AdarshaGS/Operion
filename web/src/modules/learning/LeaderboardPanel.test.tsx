import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LearningScope } from "../../api/learning";

vi.mock("../../api/learning", () => ({
	getStudentLeaderboard: vi.fn(async () => []),
	grantReward: vi.fn(),
	listSectionRewards: vi.fn(async () => []),
	listSectionStudents: vi.fn(async () => []),
}));

import { LeaderboardPanel } from "./LeaderboardPanel";

const section = { sectionId: 1, campusId: 1, classId: 1, className: "Grade 5", sectionName: "A" };
const base: LearningScope = { manager: false, reviewer: false, sections: [], subjects: [], quizzesEnabled: true, leaderboardsEnabled: true, overviewVisible: false };

afterEach(() => vi.restoreAllMocks());

describe("LeaderboardPanel permissions", () => {
	it("shows Grant reward to a teacher who can write in the selected section", async () => {
		render(<LeaderboardPanel scope={{ ...base, sections: [{ ...section, writableSubjectIds: [1] }] }} />);
		await screen.findByText(/score yet/);
		expect(screen.getByRole("button", { name: "Grant reward" })).toBeEnabled();
	});

	it("hides Grant reward from a read-only caller", async () => {
		render(<LeaderboardPanel scope={{ ...base, sections: [{ ...section, writableSubjectIds: [] }] }} />);
		await screen.findByText(/score yet/);
		expect(screen.queryByRole("button", { name: "Grant reward" })).not.toBeInTheDocument();
	});
});
