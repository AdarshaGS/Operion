import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const borrow = (id: number, borrowerName: string, bookTitle: string, campusId: number) => ({
	id, campusId, borrowerName, bookTitle, accessionNumber: `GHS-${id}`, borrowedDate: "2026-12-01", dueDate: "2099-01-01", status: "BORROWED",
});

vi.mock("../../api/books", () => ({ listAvailableBooks: vi.fn(async () => []), listBookCopies: vi.fn() }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn(async () => []) }));
vi.mock("../../api/borrowRecords", () => ({
	listActiveBorrows: vi.fn(async () => [borrow(1, "Asha Rao", "Cosmos", 9), borrow(2, "Ravi Kumar", "Matilda", 10)]),
	issueBook: vi.fn(),
	markBookLost: vi.fn(),
	returnBook: vi.fn(),
}));

import { BorrowPanel } from "./BorrowPanel";

afterEach(() => {
	act(() => setSelectedCampusId(null));
	vi.restoreAllMocks();
});

it("starts with a search icon that expands and filters the borrows", async () => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
		hasPermission: () => true,
		session: null,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	render(<BorrowPanel />);
	await screen.findByText("Asha Rao");
	expect(screen.getByRole("button", { name: "Issue book" })).toBeInTheDocument();
	expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	expect(screen.queryByRole("button", { name: "Filters" })).not.toBeInTheDocument();

	fireEvent.click(screen.getByRole("button", { name: "Search borrows" }));
	fireEvent.change(screen.getByRole("textbox", { name: "Search borrows" }), { target: { value: "matilda" } });
	expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
	expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
});

it("shows only books out from the campus picked in the top bar", async () => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
		hasPermission: () => true,
		session: null,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	act(() => setSelectedCampusId(9));
	render(<BorrowPanel />);
	await screen.findByText("Asha Rao");
	expect(screen.queryByText("Ravi Kumar")).not.toBeInTheDocument();
	act(() => setSelectedCampusId(10));
	expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
	expect(screen.queryByText("Asha Rao")).not.toBeInTheDocument();
	act(() => setSelectedCampusId(11));
	expect(screen.getByText("No active borrows at this campus.")).toBeInTheDocument();
});
