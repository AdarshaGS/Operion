// A guardian has their own portal, separate from the staff app: they see their linked
// child's records there, and staff screens and staff endpoints stay closed to them.

import { expect, test } from "@playwright/test";
import { API_BASE_URL } from "../../api/client";
import { tokenFor } from "../../support/auth";

test("staff screens send a guardian back to the parent portal", async ({ page }) => {
	for (const path of ["/students", "/fees", "/hr", "/settings", "/dashboard"]) {
		await page.goto(path);
		await expect(page, `${path} should not open for a guardian`).toHaveURL(/\/portal\/guardian$/);
	}
	await expect(page.getByRole("button", { name: "Students", exact: true })).toHaveCount(0); // no staff sidebar
});

test("the backend refuses staff endpoints to a guardian", async ({ request }) => {
	const headers = { Authorization: `Bearer ${tokenFor("guardian")}` };
	for (const path of ["/api/v1/students", "/api/v1/hr/staff", "/api/v1/dashboard/summary"]) {
		expect((await request.get(`${API_BASE_URL}${path}`, { headers })).status(), path).toBe(403);
	}
});
