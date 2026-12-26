import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { FeesPage } from "../../../pages/fees/FeesPage";
import { AUTH_DIR } from "../../../env";
import type { SeedData } from "../../../global-setup";

const seed: SeedData = JSON.parse(readFileSync(join(AUTH_DIR, "seed.json"), "utf-8"));

test("creating a fee category and a fee structure through the real forms end to end", async ({ page }) => {
	const categoryName = `UI Tuition Fee ${Date.now()}`;
	const fees = new FeesPage(page);
	await fees.open();

	await fees.addCategory({ name: categoryName });
	await expect(fees.categoryRow(categoryName)).toBeVisible();

	await fees.selectStructureScope(seed.academicYearName, seed.className);
	await fees.addStructure({ categoryName, amount: 5000, installmentDueDate: "2026-07-01", className: seed.className });
	await expect(fees.structureRow(categoryName)).toBeVisible();
	await expect(fees.structureRow(categoryName)).toContainText(/5,?000/);
});
