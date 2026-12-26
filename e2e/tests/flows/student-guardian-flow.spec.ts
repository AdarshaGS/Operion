// Student/Guardian flow. Operion has no separate "Student" login - a guardian claims a
// portal invite (see api/parentPortal.ts) and gets their own portal, showing the linked
// child's attendance, fees, payments and results. Runs unauthenticated and logs in through
// the real form as its first step, using the password the invite was claimed with in
// global-setup.ts. Staff screens stay closed: tests/parent-portal/restricted-view.spec.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { LoginPage } from "../../pages/auth/LoginPage";
import { trackDiagnostics } from "../../support/diagnostics";
import { verifyFullPageScroll } from "../../support/scroll";
import { AUTH_DIR } from "../../env";
import { FIXED_PASSWORD, type SeedData } from "../../global-setup";

const seed: SeedData = JSON.parse(readFileSync(join(AUTH_DIR, "seed.json"), "utf-8"));

test("Student/Guardian: logs in to the parent portal, sees the linked child, and cannot reach staff or platform screens", async ({ page }) => {
	const diagnostics = trackDiagnostics(page);

	await test.step("1. Log in as Guardian - lands on the parent portal with the linked child's records", async () => {
		const login = new LoginPage(page);
		await login.open();
		await login.login(seed.organisationSlug, `guardian@${seed.organisationSlug}.test`, FIXED_PASSWORD);
		await expect(page).toHaveURL(/\/portal\/guardian$/);
		await expect(page.getByRole("heading", { name: "Parent portal" })).toBeVisible();
		await expect(page.getByText("No children are linked")).toHaveCount(0);
		await expect(page.getByText("Attendance this month")).toBeVisible();
		await expect(page.getByText("Fees outstanding")).toBeVisible();
		await expect(page.getByRole("alert").filter({ hasText: /failed/i })).toHaveCount(0);
		await verifyFullPageScroll(page);
		diagnostics.assertClean("parent portal");
	});

	await test.step("Staff screens send the guardian back to the portal", async () => {
		await page.goto("/students");
		await expect(page).toHaveURL(/\/portal\/guardian$/);
	});

	await test.step("Cannot reach platform administration - a different auth plane entirely", async () => {
		await page.goto("/platform/dashboard");
		await expect(page).toHaveURL(/\/platform\/login/);
	});
});
