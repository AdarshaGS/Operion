import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as borrowApi from "../../api/borrowRecords";
import { setSelectedCampusId } from "../../layout/selectedCampus";
import { OverduePanel } from "./OverduePanel";

vi.mock("../../api/borrowRecords", () => ({ listOverdueBorrows: vi.fn(), sendOverdueReminder: vi.fn() }));

beforeEach(() => {
	vi.clearAllMocks();
	setSelectedCampusId(null);
});
afterEach(() => {
	cleanup();
	setSelectedCampusId(null);
});

describe("OverduePanel", () => {
	it("shows the all-clear only after the list has loaded empty", async () => {
		vi.mocked(borrowApi.listOverdueBorrows).mockResolvedValue([]);
		render(<OverduePanel />);
		expect(screen.queryByText("No overdue books")).not.toBeInTheDocument();
		expect(screen.getByLabelText("Loading overdue books")).toBeInTheDocument();
		expect(await screen.findByText("No overdue books")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("does not claim nothing is overdue when the load fails, and recovers on refresh", async () => {
		vi.mocked(borrowApi.listOverdueBorrows).mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce([]);
		render(<OverduePanel />);
		expect(await screen.findByText("Failed to load overdue books")).toBeInTheDocument();
		expect(screen.queryByText("No overdue books")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
		expect(await screen.findByText("No overdue books")).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("asks for the selected campus, and a late answer for the previous campus is ignored", async () => {
		const row = (id: number, borrowerName: string) => ({ id, borrowerName, bookTitle: "Atlas", accessionNumber: `A${id}`, dueDate: "2026-01-01", daysOverdue: 3, fineDue: 0 }) as borrowApi.OverdueBorrowResponse;
		let answerOld: (rows: borrowApi.OverdueBorrowResponse[]) => void = () => {};
		vi.mocked(borrowApi.listOverdueBorrows).mockImplementation((campusId) =>
			campusId === 4 ? new Promise((resolve) => { answerOld = resolve; }) : Promise.resolve([row(2, "Bala Iyer")]));
		setSelectedCampusId(4);
		vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
		render(<OverduePanel />);
		expect(borrowApi.listOverdueBorrows).toHaveBeenLastCalledWith(4);
		act(() => setSelectedCampusId(7));
		expect(borrowApi.listOverdueBorrows).toHaveBeenLastCalledWith(7);
		expect(await screen.findByText("Bala Iyer")).toBeInTheDocument();
		await act(async () => answerOld([row(1, "Asha Nair")]));
		expect(screen.queryByText("Asha Nair")).not.toBeInTheDocument();
		expect(screen.getByText("Bala Iyer")).toBeInTheDocument();
	});
});
