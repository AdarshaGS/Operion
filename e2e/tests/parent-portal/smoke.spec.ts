import { expect, test } from "@playwright/test";

test("guardian storageState lands authenticated on the parent portal", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveURL(/\/portal\/guardian$/);
	await expect(page.getByRole("heading", { name: "Parent portal" })).toBeVisible();
});
