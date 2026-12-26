import { expect, type Page } from "@playwright/test";

export class FeesPage {
	constructor(private readonly page: Page) {}

	async open() {
		await this.page.goto("/fees/setup");
	}

	private async chooseAction(name: string) {
		await this.page.getByRole("button", { name: "Fee structure actions" }).click();
		await this.page.getByRole("menuitem", { name }).click();
	}

	async addCategory(input: { name: string; description?: string }) {
		await this.chooseAction("Add category");
		await this.page.getByLabel("Name").fill(input.name);
		if (input.description) await this.page.getByLabel("Description").fill(input.description);
		await this.page.getByRole("button", { name: "Add", exact: true }).click();
	}

	// Scoped by table name: the same fee category name shows in both tables.
	private categoriesTable() {
		return this.page.getByRole("table", { name: "Fee categories" });
	}

	private structuresTable() {
		return this.page.getByRole("table", { name: "Class fees" });
	}

	categoryRow(name: string) {
		return this.categoriesTable().getByRole("row").filter({ hasText: name });
	}

	async selectStructureScope(academicYearName: string, className: string) {
		// The year comes from the top bar.
		await this.page.getByRole("button", { name: "Academic year" }).click();
		await this.page.getByRole("menuitem", { name: academicYearName }).click();
		await this.chooseAction("Filter by class");
		await this.page.getByRole("menu", { name: "Classes" }).getByRole("menuitem", { name: className }).first().click();
	}

	/** A one-time fee applied to one class: the full amount falls due on one date, so there is no per-instalment amount to fill. */
	async addStructure(input: { categoryName: string; amount: number; installmentDueDate: string; className: string }) {
		await this.chooseAction("Add fee");
		const dialog = this.page.getByRole("dialog", { name: "Add fee" });
		await dialog.getByRole("combobox", { name: "Fee" }).click();
		await this.page.getByRole("option", { name: input.categoryName }).click();
		await dialog.getByLabel("Total amount").fill(String(input.amount));
		await dialog.getByLabel("Due date").fill(input.installmentDueDate);
		await dialog.getByRole("radio", { name: "Class" }).check();
		await dialog.getByRole("combobox", { name: "Classes" }).click();
		await this.page.getByRole("option", { name: input.className }).first().click();
		await dialog.getByRole("button", { name: "Next" }).click();
		await dialog.getByRole("button", { name: "Apply" }).click();
		await expect(dialog).toBeHidden();
	}

	structureRow(categoryName: string) {
		return this.structuresTable().getByRole("row").filter({ hasText: categoryName });
	}
}
