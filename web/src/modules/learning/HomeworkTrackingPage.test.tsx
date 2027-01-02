import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeworkResponse, HomeworkTrackingRow } from "../../api/learning";

const mocks = vi.hoisted(() => ({ listHomework: vi.fn(), getHomeworkSubmissions: vi.fn(), saveHomeworkChecks: vi.fn(), getLearningScope: vi.fn() }));
vi.mock("../../api/learning", () => ({ ...mocks, reviewHomeworkSubmission: vi.fn() }));

import { HomeworkTrackingPage } from "./HomeworkTrackingPage";

function hw(id: number, campusId: number, title: string, sectionId = 1): HomeworkResponse {
	return {
		id, campusId, sectionId, className: "Grade 5", sectionName: "A", subjectId: 1, subjectName: "Maths", title, description: null, dueDate: "2026-11-20",
		attachmentRef: null, attachmentUrl: null, status: "ACTIVE", assignedByName: "Asha", enrolled: 25, submitted: 0, reviewed: 0, done: 15, lateDone: 3, notDone: 2,
	};
}

function row(studentId: number, roll: number, result: HomeworkTrackingRow["checkResult"] = null): HomeworkTrackingRow {
	return { studentId, studentName: `Student ${studentId}`, rollNumber: roll, submissionId: null, status: "NOT_SUBMITTED", late: false, submittedAt: null, submissionText: null, attachmentUrl: null, feedback: null, checkResult: result, checkNote: null, feeBlocked: false };
}

const scopeFor = (writable: number[]) => ({ sections: [{ sectionId: 1, campusId: 1, classId: 1, className: "Grade 5", sectionName: "A", writableSubjectIds: writable }], subjects: [] });

function Where() {
	const { pathname, search } = useLocation();
	return <div>{`at ${pathname}${search}`}</div>;
}

function renderPage(base = "/learning", id = 1) {
	render(
		<MemoryRouter initialEntries={[{ pathname: `${base}/homework/${id}`, state: { backSearch: "?section=1" } }]}>
			<Routes>
				<Route path={`${base}/homework/:homeworkId`} element={<HomeworkTrackingPage />} />
				<Route path={base} element={<Where />} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	mocks.getLearningScope.mockResolvedValue(scopeFor([1]));
	mocks.listHomework.mockResolvedValue([hw(1, 1, "Fractions")]);
	mocks.getHomeworkSubmissions.mockResolvedValue([row(11, 2), row(10, 1, "DONE"), row(12, 3)]);
});
afterEach(() => vi.clearAllMocks());

describe("HomeworkTrackingPage", () => {
	it("saves only the rows that changed", async () => {
		mocks.saveHomeworkChecks.mockResolvedValue([row(10, 1, "DONE"), row(11, 2, "LATE"), row(12, 3)]);
		renderPage();
		const group = await screen.findByRole("group", { name: "Result for Student 11" });
		fireEvent.click(within(group).getByRole("button", { name: "Late" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.saveHomeworkChecks).toHaveBeenCalled());
		expect(mocks.saveHomeworkChecks).toHaveBeenCalledWith(1, [{ studentId: 11, result: "LATE", note: null }]);
	});

	it("marks all unmarked students done", async () => {
		renderPage();
		await screen.findByRole("group", { name: "Result for Student 11" });
		fireEvent.click(screen.getByRole("button", { name: "Mark all done" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.saveHomeworkChecks).toHaveBeenCalled());
		expect(mocks.saveHomeworkChecks.mock.calls[0][1]).toEqual([
			{ studentId: 11, result: "DONE", note: null },
			{ studentId: 12, result: "DONE", note: null },
		]);
	});

	it("leaves a student with an unpaid admission fee out of marking, so the rest still save", async () => {
		mocks.getHomeworkSubmissions.mockResolvedValue([row(10, 1), { ...row(11, 2), feeBlocked: true }]);
		mocks.saveHomeworkChecks.mockResolvedValue([row(10, 1, "DONE"), { ...row(11, 2), feeBlocked: true }]);
		renderPage();
		await screen.findByRole("group", { name: "Result for Student 10" });
		expect(screen.queryByRole("group", { name: "Result for Student 11" })).toBeNull();
		expect(screen.getByText(/Admission fee not paid/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Mark all done" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.saveHomeworkChecks).toHaveBeenCalledWith(1, [{ studentId: 10, result: "DONE", note: null }]));
	});

	it("is read-only for a caller who cannot write", async () => {
		mocks.getLearningScope.mockResolvedValue(scopeFor([]));
		renderPage();
		await screen.findByText("Student 11");
		expect(screen.queryByRole("group")).toBeNull();
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Mark all done" })).toBeNull();
	});

	it.each(["/learning", "/portal/teaching"])("goes back to the Homework tab of %s with the section still picked", async (base) => {
		renderPage(base);
		fireEvent.click(await screen.findByRole("button", { name: "Back to homework" }));
		expect(await screen.findByText(`at ${base}?section=1&tab=homework`)).toBeInTheDocument();
	});

	it("asks before leaving with unsaved marks", async () => {
		renderPage();
		const group = await screen.findByRole("group", { name: "Result for Student 11" });
		fireEvent.click(within(group).getByRole("button", { name: "Late" }));
		fireEvent.click(screen.getByRole("button", { name: "Back to homework" }));
		fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
		expect(await screen.findByText(/^at \/learning/)).toBeInTheDocument();
	});

	it("has no marking controls on a cancelled homework", async () => {
		mocks.listHomework.mockResolvedValue([{ ...hw(1, 1, "Fractions"), status: "CANCELLED" }]);
		renderPage();
		await screen.findByText("Student 11");
		expect(screen.queryByRole("group")).toBeNull();
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
	});

	it("says so when the homework is not in the caller's list", async () => {
		renderPage("/learning", 99);
		expect(await screen.findByText(/was not found/)).toBeInTheDocument();
		expect(mocks.getHomeworkSubmissions).not.toHaveBeenCalled();
	});
});
