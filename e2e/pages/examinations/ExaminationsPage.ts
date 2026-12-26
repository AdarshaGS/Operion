import type { Page } from "@playwright/test";

export class ExaminationsPage {
	constructor(private readonly page: Page) {}

	async open() {
		await this.page.goto("/examinations");
	}

	/** The page follows the academic year picked in the top bar. */
	async selectAcademicYear(academicYearName: string) {
		await this.page.getByRole("button", { name: "Academic year", exact: true }).click();
		await this.page.getByRole("menuitem", { name: academicYearName }).click();
	}

	async addExam(input: { name: string; examType?: "UNIT_TEST" | "MID_TERM" | "FINAL" | "OTHER" }) {
		await this.page.getByRole("button", { name: "Examination actions" }).click();
		await this.page.getByRole("menuitem", { name: "Create examination" }).click();
		const dialog = this.page.getByRole("dialog");
		await dialog.getByRole("textbox", { name: "Name" }).fill(input.name);
		if (input.examType) {
			await dialog.getByRole("combobox", { name: "Type" }).click();
			await this.page.getByRole("option", { name: input.examType, exact: true }).click();
		}
		await dialog.getByRole("button", { name: "Create", exact: true }).click();
	}

	examRow(name: string) {
		return this.page.getByRole("row").filter({ hasText: name });
	}
}
