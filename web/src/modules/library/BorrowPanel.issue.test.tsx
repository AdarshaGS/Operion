import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const book = (id: number, title: string) => ({ id, isbn: null, title, author: null, publisher: null, category: null, edition: null, status: "ACTIVE" });
const copy = (id: number, bookId: number, campusId: number, status = "AVAILABLE") => ({
	id, bookId, campusId, accessionNumber: `GHS-${id}`, status, acquiredDate: null, shelfLocation: null,
});

vi.mock("../../api/books", () => ({ listAvailableBooks: vi.fn(async () => [book(1, "Cosmos"), book(2, "Matilda")]), listBookCopies: vi.fn() }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn(async () => [{ id: 5, firstName: "Asha", lastName: "Rao" }, { id: 6, firstName: "Manasa", lastName: "SV" }]) }));
vi.mock("../../api/borrowRecords", () => ({
	listActiveBorrows: vi.fn(async () => []),
	checkBorrower: vi.fn(async () => null),
	listUnavailableBorrowerIds: vi.fn(async () => [6]),
	issueBook: vi.fn(async () => ({})),
	markBookLost: vi.fn(),
	returnBook: vi.fn(),
}));

import { listAvailableBooks, listBookCopies } from "../../api/books";
import { ApiError } from "../../api/client";
import { checkBorrower, issueBook, listUnavailableBorrowerIds } from "../../api/borrowRecords";
import { BorrowPanel } from "./BorrowPanel";

async function pick(label: RegExp, option: string) {
	fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
	fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function openIssue() {
	render(<BorrowPanel />);
	await screen.findByText("No active borrows at this campus.");
	fireEvent.click(screen.getByRole("button", { name: "Issue book" }));
	await waitFor(() => expect(screen.getByRole("combobox", { name: /Book/ })).not.toHaveAttribute("aria-disabled"));
	await waitFor(() => expect(screen.getByRole("combobox", { name: /Borrower/ })).toBeEnabled());
}

beforeEach(() => {
	act(() => setSelectedCampusId(9));
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
		hasPermission: () => true,
		session: null,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
});
afterEach(() => {
	act(() => setSelectedCampusId(null));
	vi.restoreAllMocks();
});

describe("issuing a book", () => {
	it("assigns the first available copy at the selected campus", async () => {
		vi.mocked(listBookCopies).mockResolvedValue([copy(1, 1, 10), copy(2, 1, 9, "BORROWED"), copy(3, 1, 9), copy(4, 1, 9)]);
		await openIssue();
		expect(listAvailableBooks).toHaveBeenCalledWith(9);
		await pick(/Borrower/, "Asha Rao");
		await pick(/Book/, "Cosmos");
		expect(await screen.findByRole("combobox", { name: /Copy/ })).toHaveTextContent("GHS-3");
		fireEvent.click(screen.getByRole("button", { name: "Issue" }));
		await waitFor(() => expect(issueBook).toHaveBeenCalledWith(expect.objectContaining({ bookCopyId: 3, borrowerPersonId: 5 })));
	});

	it("says to select a different book when the copy went after the list loaded", async () => {
		vi.mocked(listBookCopies).mockResolvedValue([copy(1, 1, 10)]);
		await openIssue();
		await pick(/Borrower/, "Asha Rao");
		await pick(/Book/, "Cosmos");
		expect(await screen.findByText("No copy of this book is available at this campus. Select a different book.")).toBeInTheDocument();
		expect(screen.queryByRole("combobox", { name: /Copy/ })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Issue" })).toBeDisabled();
	});

	it("shows in the popup that a borrower is over the limit as soon as they are picked, and blocks Issue", async () => {
		vi.mocked(listBookCopies).mockResolvedValue([copy(3, 1, 9)]);
		vi.mocked(checkBorrower).mockResolvedValueOnce("Asha Rao already has 3 books out, the maximum is 3");
		await openIssue();
		await pick(/Borrower/, "Asha Rao");
		expect(await within(screen.getByRole("dialog")).findByText("Asha Rao already has 3 books out, the maximum is 3")).toBeInTheDocument();
		expect(checkBorrower).toHaveBeenLastCalledWith(5);
		await pick(/Book/, "Cosmos");
		await screen.findByRole("combobox", { name: /Copy/ });
		expect(screen.getByRole("button", { name: "Issue" })).toBeDisabled();
	});

	it("leaves out people who cannot borrow", async () => {
		await openIssue();
		expect(listUnavailableBorrowerIds).toHaveBeenLastCalledWith(9);
		fireEvent.mouseDown(screen.getByRole("combobox", { name: /Borrower/ }));
		expect(await screen.findByRole("option", { name: "Asha Rao" })).toBeInTheDocument();
		expect(screen.queryByRole("option", { name: "Manasa SV" })).not.toBeInTheDocument();
	});

	it("finds a borrower by typing part of the name", async () => {
		vi.mocked(listUnavailableBorrowerIds).mockResolvedValueOnce([]);
		await openIssue();
		const borrower = screen.getByRole("combobox", { name: /Borrower/ });
		// MUI clears text typed into a box without focus, which a real user cannot do.
		act(() => borrower.focus());
		fireEvent.mouseDown(borrower);
		expect(await screen.findAllByRole("option")).toHaveLength(2);
		fireEvent.change(borrower, { target: { value: "mana" } });
		expect(screen.getAllByRole("option")).toHaveLength(1);
		fireEvent.click(screen.getByRole("option", { name: "Manasa SV" }));
		expect(borrower).toHaveValue("Manasa SV");
		expect(checkBorrower).toHaveBeenLastCalledWith(6);
	});

	it("shows a refused issue inside the popup, not on the page behind", async () => {
		vi.mocked(listBookCopies).mockResolvedValue([copy(3, 1, 9)]);
		vi.mocked(issueBook).mockRejectedValueOnce(new ApiError(409, "Copy GHS-3 is not available"));
		await openIssue();
		await pick(/Borrower/, "Asha Rao");
		await pick(/Book/, "Cosmos");
		await screen.findByRole("combobox", { name: /Copy/ });
		fireEvent.click(screen.getByRole("button", { name: "Issue" }));
		expect(await within(screen.getByRole("dialog")).findByText("Copy GHS-3 is not available")).toBeInTheDocument();
		expect(screen.getAllByText("Copy GHS-3 is not available")).toHaveLength(1);
	});

	it("ignores copies that arrive late for a book no longer chosen", async () => {
		let resolveFirst: (copies: ReturnType<typeof copy>[]) => void = () => {};
		vi.mocked(listBookCopies).mockImplementation((id) =>
			id === 1 ? new Promise((resolve) => { resolveFirst = resolve; }) : Promise.resolve([copy(8, 2, 9)]),
		);
		await openIssue();
		await pick(/Book/, "Cosmos");
		await pick(/Book/, "Matilda");
		expect(await screen.findByRole("combobox", { name: /Copy/ })).toHaveTextContent("GHS-8");
		await act(async () => resolveFirst([copy(3, 1, 9)]));
		expect(screen.getByRole("combobox", { name: /Copy/ })).toHaveTextContent("GHS-8");
	});
});
