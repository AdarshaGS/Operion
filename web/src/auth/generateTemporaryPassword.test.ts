import { describe, expect, it } from "vitest";
import { generateTemporaryPassword } from "./generateTemporaryPassword";

describe("generateTemporaryPassword", () => {
	it("is 12 characters with upper, lower and digit and no ambiguous characters", () => {
		for (let i = 0; i < 200; i++) {
			const p = generateTemporaryPassword();
			expect(p).toHaveLength(12);
			expect(p).toMatch(/[A-Z]/);
			expect(p).toMatch(/[a-z]/);
			expect(p).toMatch(/[0-9]/);
			expect(p).not.toMatch(/[0O1lI]/);
		}
	});

	it("differs between calls", () => {
		const set = new Set(Array.from({ length: 10 }, () => generateTemporaryPassword()));
		expect(set.size).toBe(10);
	});
});
