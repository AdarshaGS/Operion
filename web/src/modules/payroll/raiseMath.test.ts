import { describe, expect, it } from "vitest";
import {
	applyIncrease, arrearsPossible, basicFromAmount, basicFromPercent, parseBasic, percentIncrease, reasonProblem, rowProblem, totalIncrease,
} from "./raiseMath";

describe("raise arithmetic", () => {
	it("raises by a percent without floating-point error, rounded half up to 2 decimals", () => {
		expect(basicFromPercent(20000, "10")).toBe(22000);
		expect(basicFromPercent(1000.1, "10")).toBe(1100.11);
		expect(basicFromPercent(100.05, "10")).toBe(110.06);
		expect(basicFromPercent(0.1, "200")).toBe(0.3);
		expect(basicFromPercent(999999999999.99, "0.01")).toBe(1000099999999.99);
		expect(basicFromPercent(20000, "abc")).toBeNull();
		expect(basicFromPercent(20000, "-5")).toBeNull();
	});

	it("raises by an amount to the paisa", () => {
		expect(basicFromAmount(0.1, "0.2")).toBe(0.3);
		expect(basicFromAmount(20000, "1500.5")).toBe(21500.5);
		expect(basicFromAmount(20000, "")).toBeNull();
	});

	it("gives an empty text for an empty common value", () => {
		expect(applyIncrease(20000, "percent", " ")).toBe("");
		expect(applyIncrease(20000, "percent", "5")).toBe("21000");
		expect(applyIncrease(20000, "amount", "500")).toBe("20500");
	});

	it("works out the percentage between two basics", () => {
		expect(percentIncrease(20000, 23000)).toBe(15);
		expect(percentIncrease(30000, 31000)).toBe(3.33);
		expect(percentIncrease(0, 100)).toBeNull();
	});

	it("sums increases exactly", () => {
		expect(totalIncrease([{ currentBasic: 0.1, newBasic: 0.2 }, { currentBasic: 0.2, newBasic: 0.4 }])).toBe(0.3);
		expect(totalIncrease([])).toBe(0);
	});

	it("parses typed basics", () => {
		expect(parseBasic("22000.50")).toBe(22000.5);
		expect(parseBasic("x")).toBeNaN();
	});

	describe("row problems", () => {
		const base = { currentBasic: 20000, effectiveFrom: "2027-04-01", currentEffectiveFrom: "2026-04-01" };
		it("accepts a higher basic with at most 2 decimals and a later date", () => {
			expect(rowProblem({ ...base, newText: "22000.5" })).toBeNull();
		});
		it("refuses empty, not higher, too many decimals, too large and non-numbers", () => {
			expect(rowProblem({ ...base, newText: "" })).toMatch(/Enter the new basic/);
			expect(rowProblem({ ...base, newText: "20000" })).toMatch(/higher/);
			expect(rowProblem({ ...base, newText: "19000" })).toMatch(/higher/);
			expect(rowProblem({ ...base, newText: "20000.001" })).toMatch(/2 decimals/);
			expect(rowProblem({ ...base, newText: "1000000000000" })).toMatch(/large/);
			expect(rowProblem({ ...base, newText: "1e5" })).toMatch(/number/);
		});
		it("refuses a date that is not after the current structure's", () => {
			expect(rowProblem({ ...base, newText: "22000", effectiveFrom: "2026-04-01" })).toMatch(/after 2026-04-01/);
			expect(rowProblem({ ...base, newText: "22000", effectiveFrom: "2026-03-01" })).toMatch(/after/);
			expect(rowProblem({ ...base, newText: "22000", effectiveFrom: "" })).toBeNull();
		});
	});

	it("knows when arrears can exist", () => {
		expect(arrearsPossible("2026-11-01", "2026-12-27")).toBe(true);
		expect(arrearsPossible("2026-12-01", "2026-12-27")).toBe(false);
		expect(arrearsPossible("", "2026-12-27")).toBe(false);
	});

	it("checks the owner's reason", () => {
		expect(reasonProblem("   ")).toMatch(/required/);
		expect(reasonProblem("x".repeat(501))).toMatch(/500/);
		expect(reasonProblem(" fine ")).toBeNull();
	});
});
