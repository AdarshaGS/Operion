import type { Page } from "@playwright/test";

export class AttendancePage {
	constructor(private readonly page: Page) {}

	async open() {
		await this.page.goto("/attendance");
	}

	/** Picks the working date in the top bar (the date pill opens a small date picker); attendance screens follow it. */
	async setTopBarDate(date: string) {
		await this.page.getByRole("button", { name: "Date", exact: true }).click();
		await this.page.getByLabel("Pick a date").fill(date);
		await this.page.keyboard.press("Escape");
	}

	/** Opens the section's register on its own page from the Overview row (Mark Now / View) for the given date. */
	async loadRegister(className: string, sectionName: string, date: string) {
		await this.setTopBarDate(date);
		const row = this.page.getByRole("row").filter({ hasText: `${className} - ${sectionName}` });
		await row.getByRole("button", { name: /^(Mark Now|View)$/ }).click();
		await this.page.waitForURL(/\/attendance\/register\//);
	}

	draftRow(studentName: string) {
		return this.page.getByRole("row").filter({ hasText: studentName });
	}

	async setDraftStatus(studentName: string, status: "PRESENT" | "ABSENT" | "LATE" | "HALF_DAY") {
		const row = this.draftRow(studentName);
		await row.getByRole("combobox").click();
		await this.page.getByRole("option", { name: status, exact: true }).click();
	}

	async submitMarks() {
		await this.page.getByRole("button", { name: "Submit marks" }).click();
	}

	registerRow(studentName: string) {
		return this.page.getByRole("row").filter({ hasText: studentName });
	}

	async submitRegister() {
		await this.page.getByRole("button", { name: "Submit", exact: true }).click();
	}

	async lockRegister() {
		await this.page.getByRole("button", { name: "Lock", exact: true }).click();
	}
}
