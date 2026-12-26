import { describe, expect, it } from "vitest";
import { filterByCampusAndYear } from "./scopedSchoolClasses";

const classes = [
	{ id: 1, campusId: 1, academicYearId: 10 },
	{ id: 2, campusId: 1, academicYearId: 11 },
	{ id: 3, campusId: 2, academicYearId: 10 },
];

describe("filterByCampusAndYear", () => {
	it("keeps only the campus and year picked", () => {
		expect(filterByCampusAndYear(classes, 1, 10).map((c) => c.id)).toEqual([1]);
	});
	it("treats null on an axis as no filter", () => {
		expect(filterByCampusAndYear(classes, null, 10).map((c) => c.id)).toEqual([1, 3]);
		expect(filterByCampusAndYear(classes, 1, null).map((c) => c.id)).toEqual([1, 2]);
		expect(filterByCampusAndYear(classes, null, null)).toHaveLength(3);
	});
});
