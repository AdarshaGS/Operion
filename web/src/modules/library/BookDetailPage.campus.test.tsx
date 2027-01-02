import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const copy = (id: number, campusId: number) => ({
	id, bookId: 1, campusId, accessionNumber: `GHS-${id}`, status: "AVAILABLE", acquiredDate: null, shelfLocation: null,
});

vi.mock("../../api/books", () => ({
	listBooks: vi.fn(async () => [{ id: 1, isbn: null, title: "Cosmos", author: null, publisher: null, category: null, edition: null, status: "ACTIVE" }]),
	listBookCopies: vi.fn(async () => [copy(1, 9), copy(2, 10)]),
}));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn(async () => [{ id: 9, name: "Main" }, { id: 10, name: "Branch" }]) }));

import { BookDetailPage } from "./BookDetailPage";

afterEach(() => {
	act(() => setSelectedCampusId(null));
	vi.restoreAllMocks();
});

it("lists and adds copies only for the selected campus, and all of them under All campuses", async () => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
	act(() => setSelectedCampusId(10));
	render(
		<MemoryRouter initialEntries={["/library/books/1"]}>
			<Routes>
				<Route path="/library/books/:bookId" element={<BookDetailPage />} />
			</Routes>
		</MemoryRouter>,
	);
	expect(await screen.findByText("GHS-2")).toBeInTheDocument();
	expect(screen.queryByText("GHS-1")).not.toBeInTheDocument();
	act(() => setSelectedCampusId(null));
	expect(screen.getByText("GHS-1")).toBeInTheDocument();
	expect(screen.getByText("GHS-2")).toBeInTheDocument();
	act(() => setSelectedCampusId(11));
	expect(screen.getByText("No copies at this campus yet.")).toBeInTheDocument();

	act(() => setSelectedCampusId(9));
	fireEvent.click(screen.getByRole("button", { name: "Add copy" }));
	const campus = within(screen.getByRole("dialog")).getByRole("combobox", { name: /Campus/ });
	expect(campus).toHaveTextContent("Main");
	fireEvent.mouseDown(campus);
	expect(screen.getAllByRole("option")).toHaveLength(1);
});
