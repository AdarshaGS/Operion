import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const book = (id: number, title: string, category: string) => ({
	id, isbn: null, title, author: null, publisher: null, category, edition: null, status: "ACTIVE",
});

vi.mock("../../api/books", () => ({
	listBooks: vi.fn(async () => [book(1, "Wings of Fire", "Biography"), book(2, "Cosmos", "Science")]),
	createBook: vi.fn(),
	updateBook: vi.fn(),
}));

import { createBook, listBooks } from "../../api/books";
import { BooksPanel } from "./BooksPanel";

function ShowPath() {
	return <span data-testid="path">{useLocation().pathname}</span>;
}

beforeEach(() => {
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

describe("BooksPanel search and category", () => {
	it("starts as icons, and each expands and filters the list", async () => {
		render(
			<MemoryRouter>
				<BooksPanel />
			</MemoryRouter>,
		);
		await screen.findByText("Cosmos");
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Search books" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Search books" }), { target: { value: "wings" } });
		expect(screen.getByText("Wings of Fire")).toBeInTheDocument();
		expect(screen.queryByText("Cosmos")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Category" }));
		fireEvent.click(screen.getByRole("option", { name: "Science" }));
		expect(screen.getByText("Cosmos")).toBeInTheDocument();
		expect(screen.queryByText("Wings of Fire")).not.toBeInTheDocument();
	});

	it("shows 25 books a page, and a search goes back to the first page", async () => {
		vi.mocked(listBooks).mockResolvedValueOnce(Array.from({ length: 30 }, (_, i) => book(i + 1, `Book ${i + 1}`, "Science")));
		render(
			<MemoryRouter>
				<BooksPanel />
			</MemoryRouter>,
		);
		await screen.findByText("Book 25");
		expect(screen.queryByText("Book 26")).not.toBeInTheDocument();
		expect(screen.getByText("1–25 of 30")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /next page/i }));
		expect(screen.getByText("Book 26")).toBeInTheDocument();
		expect(screen.queryByText("Book 25")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Search books" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Search books" }), { target: { value: "book" } });
		expect(screen.getByText("Book 1")).toBeInTheDocument();
		expect(screen.getByText("1–25 of 30")).toBeInTheDocument();
	});

	it("follows the selected campus and ignores a late answer for the previous one", async () => {
		let answerOld: (books: ReturnType<typeof book>[]) => void = () => {};
		vi.mocked(listBooks).mockImplementation((campusId) =>
			campusId === 9 ? new Promise((resolve) => { answerOld = resolve; }) : Promise.resolve([book(2, "Cosmos", "Science")]),
		);
		act(() => setSelectedCampusId(9));
		render(
			<MemoryRouter>
				<BooksPanel />
			</MemoryRouter>,
		);
		expect(listBooks).toHaveBeenLastCalledWith(9);
		act(() => setSelectedCampusId(10));
		expect(listBooks).toHaveBeenLastCalledWith(10);
		expect(await screen.findByText("Cosmos")).toBeInTheDocument();
		await act(async () => answerOld([book(1, "Wings of Fire", "Biography")]));
		expect(screen.queryByText("Wings of Fire")).not.toBeInTheDocument();
		expect(screen.getByText("Cosmos")).toBeInTheDocument();
	});

	it.each([
		[9, "/library/books/77"],
		[null, "/"],
	])("after adding a book with campus %s selected, shows %s", async (campusId, path) => {
		vi.mocked(listBooks).mockResolvedValue([book(1, "Wings of Fire", "Biography")]);
		vi.mocked(createBook).mockResolvedValue(book(77, "Dune", "Fiction"));
		act(() => setSelectedCampusId(campusId));
		render(
			<MemoryRouter>
				<BooksPanel />
				<ShowPath />
			</MemoryRouter>,
		);
		await screen.findByText("Wings of Fire");
		fireEvent.click(screen.getByRole("button", { name: "Add book" }));
		fireEvent.change(screen.getByRole("textbox", { name: /Title/ }), { target: { value: "Dune" } });
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() => expect(createBook).toHaveBeenCalled());
		await waitFor(() => expect(screen.getByTestId("path")).toHaveTextContent(path));
	});
});
