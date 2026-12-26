import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/timetable", () => ({
	getTimetableSettings: vi.fn(),
	updateTimetableSettings: vi.fn(),
}));

import { getTimetableSettings, updateTimetableSettings } from "../../api/timetable";
import { TimetableRulesCard } from "./TimetableRulesCard";

const SETTINGS = { gapMinutes: 0, periodMinutes: null, maxTeacherPeriodsPerDay: 8, maxTeacherPeriodsPerWeek: 18 };

function mockAuth(canManage: boolean) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasAnyPermission: () => canManage, hasPermission: () => canManage } as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getTimetableSettings).mockResolvedValue(SETTINGS as never);
});

describe("TimetableRulesCard", () => {
	it("shows the rules read-only first, with no input boxes", async () => {
		mockAuth(true);
		render(<TimetableRulesCard />);
		expect(await screen.findByText("18 periods")).toBeInTheDocument();
		expect(screen.getByText("8 periods")).toBeInTheDocument();
		expect(screen.getByText("0 min")).toBeInTheDocument();
		expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
	});

	it("edits via the pencil, saves, and returns to the read-only view", async () => {
		mockAuth(true);
		vi.mocked(updateTimetableSettings).mockResolvedValue({ ...SETTINGS, maxTeacherPeriodsPerWeek: 30 } as never);
		render(<TimetableRulesCard />);
		await screen.findByText("18 periods");
		fireEvent.click(screen.getByRole("button", { name: "Edit timetable rules" }));
		fireEvent.change(screen.getByLabelText("Max periods per teacher per week"), { target: { value: "30" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateTimetableSettings).toHaveBeenCalledWith(expect.objectContaining({ maxTeacherPeriodsPerWeek: 30 })));
		expect(await screen.findByText("30 periods")).toBeInTheDocument();
		expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
	});

	it("Cancel discards edits", async () => {
		mockAuth(true);
		render(<TimetableRulesCard />);
		await screen.findByText("18 periods");
		fireEvent.click(screen.getByRole("button", { name: "Edit timetable rules" }));
		fireEvent.change(screen.getByLabelText("Max periods per teacher per week"), { target: { value: "99" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("18 periods")).toBeInTheDocument();
		expect(updateTimetableSettings).not.toHaveBeenCalled();
	});

	it("hides the pencil without TIMETABLE_MANAGE", async () => {
		mockAuth(false);
		render(<TimetableRulesCard />);
		await screen.findByText("18 periods");
		expect(screen.queryByRole("button", { name: "Edit timetable rules" })).not.toBeInTheDocument();
	});
});
