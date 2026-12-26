import type { Page } from "@playwright/test";

export class StaffCreatePage {
	constructor(private readonly page: Page) {}

	async open() {
		await this.page.goto("/hr/staff/new");
	}

	// Creating the HR extension also requires an employee code + joining date (reused from
	// the base "member" fields) - see StaffCreatePage.tsx's handleSubmit validation.
	async fillMemberDetails(input: { firstName: string; lastName: string; email?: string; employeeCode: string; joiningDate: string }) {
		await this.page.getByLabel("First name").fill(input.firstName);
		await this.page.getByLabel("Last name").fill(input.lastName);
		// Gender is mandatory on the add-member form.
		await this.page.getByRole("combobox", { name: /^Gender/ }).click();
		await this.page.getByRole("option", { name: "Male", exact: true }).click();
		if (input.email) await this.page.getByLabel("Email").fill(input.email);
		await this.page.getByLabel("Staff ID").fill(input.employeeCode);
		await this.page.getByLabel("Joining date").fill(input.joiningDate);
	}

	async fillHrExtension(input: { designationName: string }) {
		await this.page.getByRole("combobox", { name: "Designation" }).click();
		await this.page.getByRole("option", { name: input.designationName }).click();
	}

	/** Turns on "Give login access" with an admin-set password, so the staff member can sign in straight away. */
	async giveLoginAccess(input: { email: string; roleName: string; password: string }) {
		await this.page.getByLabel("Give login access").check();
		await this.page.getByLabel("Login email").fill(input.email);
		await this.page.getByRole("combobox", { name: /^Role/ }).click();
		await this.page.getByRole("option", { name: input.roleName }).click();
		await this.page.getByLabel("Set a temporary password").check();
		await this.page.getByRole("textbox", { name: "Temporary password" }).fill(input.password);
	}

	async submit() {
		await this.page.getByRole("button", { name: "Add staff" }).click();
	}
}
