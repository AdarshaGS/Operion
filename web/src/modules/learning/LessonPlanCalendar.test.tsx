import { render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LessonPlanCalendar } from "./LessonPlanCalendar";

it("opens on the top-bar date's month and moves when that date changes", async () => {
	const fetchPlans = vi.fn(async () => []);
	const { rerender } = render(<LessonPlanCalendar fetchPlans={fetchPlans} date="2026-11-10" />);
	await waitFor(() => expect(fetchPlans).toHaveBeenLastCalledWith("2026-11-01", "2026-11-30"));
	rerender(<LessonPlanCalendar fetchPlans={fetchPlans} date="2026-12-05" />);
	await waitFor(() => expect(fetchPlans).toHaveBeenLastCalledWith("2026-12-01", "2026-12-31"));
});
