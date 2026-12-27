import { expect, test } from "@playwright/test";
import { LibraryPage } from "../../../pages/library/LibraryPage";

test("adding a book to the catalog through the real UI", async ({ page }) => {
	const title = `UI Book ${Date.now()}`;
	const library = new LibraryPage(page);
	await library.open();

	await library.addBook({ title, author: "Ada Lovelace", category: "Fiction" });
	// With a campus picked, a new title opens on its own page: it is listed there only once it has a copy.
	await expect(page.getByRole("heading", { name: title })).toBeVisible();
	await expect(page.getByText("by Ada Lovelace")).toBeVisible();
});
