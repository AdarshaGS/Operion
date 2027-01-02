/** Which campus and academic year a Learning list is limited to; null means "do not limit". */
export interface TopBarFilter {
	campusId?: number | null;
	academicYearId?: number | null;
}

/** Keeps the rows of the campus and academic year picked in the top bar. A row that carries no year (a server
 * older than this screen) is kept rather than hidden. */
export function filterByTopBar<T extends { campusId: number; academicYearId?: number | null }>(items: T[], { campusId = null, academicYearId = null }: TopBarFilter): T[] {
	return items.filter(
		(item) => (campusId === null || item.campusId === campusId) && (academicYearId === null || item.academicYearId == null || item.academicYearId === academicYearId),
	);
}
