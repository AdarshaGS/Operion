import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMonthlySummary, getStudentAttendanceHistory } from "../../api/attendance";
import { setSelectedDate } from "../../layout/selectedDate";
import { StudentAttendanceSummaryPanel } from "./StudentAttendanceSummaryPanel";

vi.mock("../../api/attendance", () => ({ getMonthlySummary: vi.fn(), getStudentAttendanceHistory: vi.fn() }));

const summary = (percentage: number) =>
	({ percentage, presentCount: 9, lateCount: 0, halfDayCount: 0, absentCount: 1, leaveCount: 0, totalMarkedDays: 10 }) as never;

describe("StudentAttendanceSummaryPanel", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(getMonthlySummary).mockResolvedValue(summary(90));
		vi.mocked(getStudentAttendanceHistory).mockResolvedValue([]);
		act(() => setSelectedDate("2026-12-26"));
	});

	it("opens on the graph for the top-bar month, with no month or year filter of its own", async () => {
		render(<StudentAttendanceSummaryPanel enrollmentId={7} />);

		expect(await screen.findByText("90% present · 10 days marked")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Graph view" })).toHaveAttribute("aria-pressed", "true");
		expect(screen.getByText("December 2026")).toBeInTheDocument();
		expect(screen.queryByLabelText("Month")).not.toBeInTheDocument();
		expect(screen.queryByLabelText("Year")).not.toBeInTheDocument();
		expect(getMonthlySummary).toHaveBeenCalledWith(7, 2026, 12);
		expect(getStudentAttendanceHistory).toHaveBeenCalledWith(7, "2026-12-01", "2026-12-31");
	});

	it("follows the top-bar date and drops the old month's figures while the new month loads", async () => {
		render(<StudentAttendanceSummaryPanel enrollmentId={7} />);
		await screen.findByText("90% present · 10 days marked");

		let resolve!: (value: never) => void;
		vi.mocked(getMonthlySummary).mockReturnValue(new Promise((done) => (resolve = done)));
		act(() => setSelectedDate("2028-02-10"));

		expect(screen.getByText("February 2028")).toBeInTheDocument();
		expect(screen.queryByText(/90% present/)).not.toBeInTheDocument();
		expect(getStudentAttendanceHistory).toHaveBeenLastCalledWith(7, "2028-02-01", "2028-02-29");

		await act(async () => resolve(summary(40)));
		expect(screen.getByText("40% present · 10 days marked")).toBeInTheDocument();
	});

	it("does not reload when another day of the same month is picked", async () => {
		render(<StudentAttendanceSummaryPanel enrollmentId={7} />);
		await screen.findByText("90% present · 10 days marked");
		act(() => setSelectedDate("2026-12-03"));
		expect(getMonthlySummary).toHaveBeenCalledTimes(1);
	});

	it("still offers the list view", async () => {
		render(<StudentAttendanceSummaryPanel enrollmentId={7} />);
		fireEvent.click(await screen.findByRole("button", { name: "List view" }));
		await waitFor(() => expect(screen.getByText(/Present 9 · Late 0/)).toBeInTheDocument());
	});
});
