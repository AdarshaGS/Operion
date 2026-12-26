import { describe, expect, it } from "vitest";
import { filterByAcademicYear, resolveAcademicYearSelection } from "./selectedAcademicYear";

describe("resolveAcademicYearSelection", () => {
	const years = [
		{ id: 1, current: false },
		{ id: 2, current: true },
	];

	it("keeps a stored year that still exists", () => {
		expect(resolveAcademicYearSelection(1, years)).toBe(1);
	});

	it("falls back to the current year when the stored one is gone or missing", () => {
		expect(resolveAcademicYearSelection(99, years)).toBe(2);
		expect(resolveAcademicYearSelection(null, years)).toBe(2);
	});

	it("uses the first year when none is current, and null when there are none", () => {
		expect(resolveAcademicYearSelection(null, [{ id: 5, current: false }])).toBe(5);
		expect(resolveAcademicYearSelection(null, [])).toBeNull();
	});
});

describe("filterByAcademicYear", () => {
	const items = [
		{ id: "a", academicYearId: 1 },
		{ id: "b", academicYearId: 2 },
	];

	it("keeps only the picked year", () => {
		expect(filterByAcademicYear(items, 2).map((i) => i.id)).toEqual(["b"]);
	});

	it("keeps everything before a year is known", () => {
		expect(filterByAcademicYear(items, null)).toHaveLength(2);
	});
});
