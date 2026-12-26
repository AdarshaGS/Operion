// Data-driven: for every (nav item, role) pair, asserts the sidebar offers exactly what the
// role's permission codes allow. A module the caller may not use is left out entirely; only
// the pinned Dashboard link stays, disabled. Owner and ALL_FUNCTIONS see everything.

import { expect, test } from "@playwright/test";
import { AppLayoutPage, NAV_ITEMS } from "../../pages/AppLayoutPage";
import { ROLE_FIXTURES } from "../../fixtures/roles";

const OWNER_BYPASSES_EVERYTHING = true;

function grantedCodesFor(projectName: string): { bypassesAll: boolean; codes: string[] } {
	if (projectName === "owner") {
		return { bypassesAll: OWNER_BYPASSES_EVERYTHING, codes: [] };
	}
	if (projectName === "allFunctionsAdmin") {
		return { bypassesAll: true, codes: ["ALL_FUNCTIONS"] };
	}
	const fixture = ROLE_FIXTURES.find((f) => f.name === projectName);
	return { bypassesAll: false, codes: fixture?.permissionCodes ?? [] };
}

for (const item of NAV_ITEMS) {
	test(`nav item "${item.label}" reflects the caller's granted permissions`, async ({ page }, testInfo) => {
		const { bypassesAll, codes } = grantedCodesFor(testInfo.project.name);
		const expectedEnabled = bypassesAll || item.requiredPermissions.length === 0 || item.requiredPermissions.some((p) => codes.includes(p));

		const layout = new AppLayoutPage(page);
		await layout.open();

		await page.waitForLoadState("networkidle"); // the sidebar shows everything until permissions load
		if (!expectedEnabled && item.label !== "Dashboard") {
			await expect(layout.navItem(item.label)).toHaveCount(0);
			return;
		}
		await expect(layout.navItem(item.label)).toBeVisible();
		await expect.poll(() => layout.isNavItemEnabled(item.label)).toBe(expectedEnabled);
	});
}
