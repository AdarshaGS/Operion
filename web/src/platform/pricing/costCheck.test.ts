import { describe, expect, it } from "vitest";
import type { PublicPriceList } from "../../pricing/priceQuote";
import { budgetsFromSummary, costCheck, costPerStudent, validateCostInput } from "./costCheck";
import type { FinanceSummaryResponse } from "../api/finance";

const list: PublicPriceList = {
	minimumAnnualAmount: 20000,
	setupFee: 0,
	termsPerYear: 3,
	quoteTerms: "",
	packs: [
		{ code: "CORE", name: "Core", description: null, core: true, pricePerStudentPerYear: 100, sortOrder: 1, modules: [] },
		{ code: "STAFF", name: "Staff", description: null, core: false, pricePerStudentPerYear: 50, sortOrder: 2, modules: [] },
	],
	discountSlabs: [],
};

// F = 120000, P = 30000 / 3 = 10000 per school, V = 90000 / (3 x 500) = 60 per student.
const base = { sharedFixed: 120000, perSchool: 30000, perStudent: 60000, k0: 3, students: 500, marginPercent: 20 };

describe("costCheck", () => {
	it("computes c(k) = (F/k + P)/s + V", () => {
		expect(costPerStudent(base, 1)).toBeCloseTo((120000 + 10000) / 500 + 40, 6);
		expect(costPerStudent(base, 2)).toBeCloseTo((60000 + 10000) / 500 + 40, 6);
		expect(costPerStudent(base, 3)).toBeCloseTo((40000 + 10000) / 500 + 40, 6);
		expect(costPerStudent(base, 5)).toBeCloseTo((24000 + 10000) / 500 + 40, 6);
	});

	it("gives rows for 1, 2, 3 and 5 schools and adds k0 when it is another number", () => {
		expect(costCheck(base, list).map((r) => r.schools)).toEqual([1, 2, 3, 5]);
		expect(costCheck({ ...base, k0: 4 }, list).map((r) => r.schools)).toEqual([1, 2, 3, 4, 5]);
	});

	it("targets cost / (1 - margin) and flags rows where the all-packs price is lower", () => {
		const rows = costCheck(base, list);
		const r1 = rows[0];
		expect(r1.allPacksPrice).toBe(150);
		expect(r1.targetPerStudent).toBeCloseTo(((130000 / 500 + 40) / 0.8), 6);
		expect(r1.belowTarget).toBe(true);
		expect(r1.yearlyRevenuePerSchool).toBe(75000);
		const r5 = rows[3];
		expect(r5.belowTarget).toBe(false);
		expect(r5.marginAtPrice).toBeCloseTo(((150 - r5.costPerStudent) / 150) * 100, 6);
		expect(rows.find((r) => r.isExpected)?.schools).toBe(3);
	});

	it("uses the minimum when the packs come to less", () => {
		const rows = costCheck({ ...base, students: 100, perStudent: 12000 }, list);
		expect(rows[0].allPacksPrice).toBe(200);
		expect(rows[0].yearlyRevenuePerSchool).toBe(20000);
	});

	it("checks the bounds", () => {
		expect(validateCostInput({ k0: 0, students: 1, marginPercent: 0 })).not.toBeNull();
		expect(validateCostInput({ k0: 1, students: 0, marginPercent: 0 })).not.toBeNull();
		expect(validateCostInput({ k0: 1, students: 1, marginPercent: -1 })).not.toBeNull();
		expect(validateCostInput({ k0: 1, students: 1, marginPercent: 96 })).not.toBeNull();
		expect(validateCostInput({ k0: 1, students: 1, marginPercent: 95 })).toBeNull();
		expect(validateCostInput({ k0: 1, students: 1, marginPercent: 0 })).toBeNull();
		expect(() => costCheck({ ...base, marginPercent: 96 }, list)).toThrow();
	});

	it("sums budgets by cost type from the finance summary", () => {
		const summary = {
			categories: [
				{ categoryId: 1, name: "a", costType: "SHARED_FIXED", budget: 100, spent: 0, remaining: 100 },
				{ categoryId: 2, name: "b", costType: "SHARED_FIXED", budget: 50, spent: 0, remaining: 50 },
				{ categoryId: 3, name: "c", costType: "PER_SCHOOL", budget: 10, spent: 0, remaining: 10 },
				{ categoryId: 4, name: "d", costType: "PER_STUDENT", budget: 5, spent: 0, remaining: 5 },
			],
		} as FinanceSummaryResponse;
		expect(budgetsFromSummary(summary)).toEqual({ sharedFixed: 150, perSchool: 10, perStudent: 5 });
	});
});
