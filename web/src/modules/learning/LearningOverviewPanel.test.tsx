import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LearningOverview, LearningScope } from "../../api/learning";

const mocks = vi.hoisted(() => ({ getLearningOverview: vi.fn() }));
vi.mock("../../api/learning", () => mocks);

import { LearningOverviewPanel } from "./LearningOverviewPanel";

const scope: LearningScope = { manager: true, reviewer: true, sections: [], subjects: [], quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: true };
const data: LearningOverview = {
	plansAwaitingReview: 3,
	homeworkDays: 7,
	syllabusBehind: [{ sectionId: 1, classId: 7, className: "Grade 5", sectionName: "A", campusId: 2, subjectId: 4, subjectName: "Maths", total: 30, completed: 10, behind: 5 }],
	teachersWithoutHomework: [{ personId: 9, name: "Asha", sections: ["Grade 5-A"], lastAssignedOn: null }],
};

describe("LearningOverviewPanel", () => {
	beforeEach(() => mocks.getLearningOverview.mockReset());

	it("sends the campus to the server and lists what needs attention", async () => {
		mocks.getLearningOverview.mockResolvedValue(data);
		const onOpenSyllabus = vi.fn();
		render(<LearningOverviewPanel scope={scope} campusId={2} onOpenLessonPlans={vi.fn()} onOpenSyllabus={onOpenSyllabus} />);
		expect(await screen.findByText("3 waiting for review")).toBeInTheDocument();
		expect(mocks.getLearningOverview).toHaveBeenCalledWith(2, null);
		expect(screen.getByText("Never")).toBeInTheDocument();
		expect(screen.getByText(/last 7 days/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Open" }));
		expect(onOpenSyllabus).toHaveBeenCalledWith({ classId: 7, subjectId: 4 });
	});

	it("asks for all campuses with null and hides the plans button from non-reviewers", async () => {
		mocks.getLearningOverview.mockResolvedValue(data);
		render(<LearningOverviewPanel scope={{ ...scope, reviewer: false }} campusId={null} onOpenLessonPlans={vi.fn()} onOpenSyllabus={vi.fn()} />);
		await screen.findByText("3 waiting for review");
		expect(mocks.getLearningOverview).toHaveBeenCalledWith(null, null);
		expect(screen.queryByRole("button", { name: "Open lesson plans" })).toBeNull();
	});

	it("shows all-good states when nothing needs attention", async () => {
		mocks.getLearningOverview.mockResolvedValue({ plansAwaitingReview: 0, homeworkDays: 7, syllabusBehind: [], teachersWithoutHomework: [] });
		render(<LearningOverviewPanel scope={scope} campusId={null} onOpenLessonPlans={vi.fn()} onOpenSyllabus={vi.fn()} />);
		expect(await screen.findAllByText(/All good/)).toHaveLength(3);
	});
});
