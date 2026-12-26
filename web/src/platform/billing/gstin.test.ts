import { describe, expect, it } from "vitest";
import { INDIAN_STATES, previewNumberFormat, stateFromGstin, validateGstin, validateIfsc, validatePan } from "./gstin";

describe("validateGstin", () => {
	it("accepts valid GSTINs, case and whitespace insensitive", () => {
		expect(validateGstin("27AAPFU0939F1ZV")).toBeNull();
		expect(validateGstin(" 29aagcb7383j1z4 ")).toBeNull();
	});
	it("treats blank as valid", () => {
		expect(validateGstin("  ")).toBeNull();
	});
	it("rejects a changed character (checksum)", () => {
		expect(validateGstin("27AAPFU0939F1ZW")).toMatch(/checksum/);
	});
	it("rejects bad format", () => {
		expect(validateGstin("27AAPFU0939")).toMatch(/15 characters/);
	});
	it("rejects state mismatch and PAN mismatch", () => {
		expect(validateGstin("27AAPFU0939F1ZV", "29")).toMatch(/does not match/);
		expect(validateGstin("27AAPFU0939F1ZV", "27", "ABCDE1234F")).toMatch(/PAN/);
		expect(validateGstin("27AAPFU0939F1ZV", "27", "AAPFU0939F")).toBeNull();
	});
});

describe("helpers", () => {
	it("derives state and lists 39 states", () => {
		expect(stateFromGstin("29AAGCB7383J1Z4")).toBe("29");
		expect(stateFromGstin("99")).toBeNull();
		expect(INDIAN_STATES).toHaveLength(39);
	});
	it("validates PAN and IFSC", () => {
		expect(validatePan("AAPFU0939F")).toBeNull();
		expect(validatePan("123")).not.toBeNull();
		expect(validateIfsc("HDFC0001234")).toBeNull();
		expect(validateIfsc("HDFC1001234")).not.toBeNull();
	});
	it("previews number formats", () => {
		expect(previewNumberFormat("OP/{FY}/{SEQ:4}").sample).toBe("OP/26-27/0001");
		expect(previewNumberFormat("OPERION/{FY}/{SEQ:6}").error).toMatch(/16/);
		expect(previewNumberFormat("OP/{SEQ:4}").error).toBeDefined();
	});
});
