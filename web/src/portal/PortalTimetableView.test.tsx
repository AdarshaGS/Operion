import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { PortalTimetableResponse } from "../api/timetable";
import { PortalTimetableView } from "./PortalTimetableView";

const week: PortalTimetableResponse = {
	weekStart: "2026-01-26",
	weekEnd: "2026-02-01",
	published: true,
	periods: [{ id: 1, ordinal: 1, label: "Period 1", startTime: "09:00:00", endTime: "09:45:00", breakSlot: false, slotType: "TEACHING", templateId: null, templateName: null }],
	entries: [
		{
			id: 11,
			sectionId: 1,
			sectionName: "A",
			className: "Grade 5",
			subjectId: 1,
			subjectName: "Maths",
			teacherPersonId: 1,
			teacherName: "Asha Rao",
			dayOfWeek: "TUESDAY",
			periodId: 1,
			roomId: null,
			roomName: null,
		},
	],
	covers: [],
	daysOff: [{ date: "2026-01-26", kind: "HOLIDAY", label: "Republic Day", campusId: 1 }],
};

describe("PortalTimetableView", () => {
	it("names a holiday and schedules nothing on it", async () => {
		render(
			<MemoryRouter>
				<PortalTimetableView title="My timetable" backTo="/portal" load={vi.fn().mockResolvedValue(week)} showTeacher showClass={false} />
			</MemoryRouter>,
		);

		const days = await screen.findByLabelText("Days off this week");
		expect(within(days).getByText(/Republic Day - holiday/)).toBeInTheDocument();
		expect(screen.getByText("Republic Day - holiday")).toBeInTheDocument(); // the greyed Monday column header
		// Only Tuesday's Maths slot is drawn; Monday has none.
		expect(screen.getAllByText("Maths")).toHaveLength(1);
	});
});
