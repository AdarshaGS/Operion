import type { ImportRowResult } from "../../../api/imports";

/** Text for the success tick after a bulk import, or null when nothing was imported
 * (an all-error file should not get a green tick). */
export function importSuccessMessage(results: ImportRowResult[]): string | null {
	const imported = results.filter((r) => r.status === "IMPORTED").length;
	if (imported === 0) return null;
	return `${imported} ${imported === 1 ? "row" : "rows"} imported`;
}
