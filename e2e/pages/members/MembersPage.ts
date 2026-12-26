import type { Page } from "@playwright/test";

export class MembersPage {
	constructor(private readonly page: Page) {}

	async open() {
		await this.page.goto("/members");
	}

	memberRow(personName: string) {
		return this.page.getByRole("row").filter({ hasText: personName });
	}
}
