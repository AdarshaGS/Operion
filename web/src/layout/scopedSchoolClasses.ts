import { useMemo } from "react";
import { filterByAcademicYear, useSelectedAcademicYearId } from "./selectedAcademicYear";
import { filterByCampus, useSelectedCampusId } from "./selectedCampus";

/** Keeps items of the picked campus AND academic year; a null on either axis (All / not loaded yet) skips that filter. */
export function filterByCampusAndYear<T extends { campusId: number; academicYearId: number }>(
	items: T[],
	campusId: number | null,
	academicYearId: number | null,
): T[] {
	return filterByAcademicYear(filterByCampus(items, campusId), academicYearId);
}

/** `items` (school classes) limited to the campus and academic year picked in the top bar. */
export function useCampusAndYearFiltered<T extends { campusId: number; academicYearId: number }>(items: T[]): T[] {
	const campusId = useSelectedCampusId();
	const academicYearId = useSelectedAcademicYearId();
	return useMemo(() => filterByCampusAndYear(items, campusId, academicYearId), [items, campusId, academicYearId]);
}
