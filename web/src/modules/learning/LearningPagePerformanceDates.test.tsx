import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ manager: false, reviewer: false, sections: [], subjects: [], quizzesEnabled: false, leaderboardsEnabled: false, overviewVisible: false }));
const isModuleEnabled = vi.hoisted(() => () => true);

vi.mock("../../api/performance", () => ({ getMyScorecard: vi.fn(async () => ({ groups: [] })) }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled }) }));
vi.mock("./useLearningScope", () => ({ useLearningScope: () => ({ scope, error: null }) }));
vi.mock("./HomeworkPanel", () => ({ HomeworkPanel: () => null }));
vi.mock("../performance/MyPerformancePanel", () => ({ MyPerformancePanel: ({ from, to }: { from: string; to: string }) => <div>{`range ${from} ${to}`}</div> }));

import { LearningPage } from "./LearningPage";

describe("My performance dates on the tab row", () => {
	it("shows the dates only on that tab and passes them to the scorecard", async () => {
		render(
			<MemoryRouter>
				<LearningPage />
			</MemoryRouter>,
		);
		const tab = await screen.findByRole("tab", { name: "My performance" });
		expect(screen.queryByLabelText("From")).toBeNull();
		fireEvent.click(tab);
		fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
		fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
		expect(screen.getByText("range 2026-11-01 2026-11-30")).toBeInTheDocument();
	});
});
