import { describe, expect, it } from "vitest";
import { quote, type PublicPriceList } from "./priceQuote";

// Same cases as the backend PriceCalculatorTest, to keep the two in step.
function pack(code: string, price: number, sortOrder: number, core = false) {
	return { code, name: code, description: null, core, pricePerStudentPerYear: price, sortOrder, modules: [] };
}

const list: PublicPriceList = {
	minimumAnnualAmount: 20000,
	setupFee: 10000,
	termsPerYear: 3,
	quoteTerms: "Terms",
	packs: [pack("CORE", 100, 1, true), pack("ACADEMICS_PLUS", 30, 2), pack("FEES_OPS", 40, 3), pack("STORES", 10, 4), pack("STAFF", 15, 5)],
	discountSlabs: [{ minStudents: 2000, discountPercent: 10 }],
};

function one(price: number): PublicPriceList {
	return { ...list, packs: [pack("CORE", price, 1, true)] };
}

describe("quote", () => {
	it("adds the core pack automatically", () => {
		const q = quote(list, ["STAFF"], 500);
		expect(q.packs.map((p) => p.code)).toEqual(["CORE", "STAFF"]);
		expect(q.ratePerStudent).toBe(115);
		expect(q.packsAnnual).toBe(57500);
		expect(q.yearlyValue).toBe(57500);
		expect(q.minimumTopUp).toBe(0);
		expect(q.setupFee).toBe(10000);
	});

	it("rejects an unknown pack and bad student counts", () => {
		expect(() => quote(list, ["NOPE"], 500)).toThrow();
		expect(() => quote(list, [], 0)).toThrow();
		expect(() => quote(list, [], 100001)).toThrow();
		expect(() => quote(list, [], 10.5)).toThrow();
		expect(() => quote(list, [], 100, 91)).toThrow();
	});

	it("picks the slab at 1999, 2000 and 5000 students", () => {
		expect(quote(list, [], 1999).discountPercent).toBe(0);
		expect(quote(list, [], 2000).discountPercent).toBe(10);
		expect(quote(list, [], 5000).discountPercent).toBe(10);
	});

	it("lets the override beat the slab", () => {
		expect(quote(list, [], 5000, 0).discountPercent).toBe(0);
		expect(quote(list, [], 100, 25).discountPercent).toBe(25);
	});

	it("rounds each rate to the paise, HALF_UP", () => {
		expect(quote(one(40), [], 100, 10).packs[0].agreedPrice).toBe(36);
		expect(quote(one(33.33), [], 100, 10).packs[0].agreedPrice).toBe(30);
		expect(quote(one(15), [], 100, 10).packs[0].agreedPrice).toBe(13.5);
	});

	it("discounts the rate, then multiplies by students", () => {
		const q = quote(one(33.33), [], 3, 10);
		expect(q.packs[0].listPrice).toBe(33.33);
		expect(q.packs[0].annualAmount).toBe(90);
	});

	it("applies the minimum top-up", () => {
		const q = quote(list, [], 100);
		expect(q.packsAnnual).toBe(10000);
		expect(q.minimumAnnual).toBe(20000);
		expect(q.yearlyValue).toBe(20000);
		expect(q.minimumTopUp).toBe(10000);
	});
});
