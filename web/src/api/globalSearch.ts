import { api } from "./client";

export interface GlobalSearchResult {
	type: "STUDENT" | "GUARDIAN" | "STAFF" | "CLASS" | "SECTION";
	/** The record the row opens - for a GUARDIAN that is the child's student id. */
	id: number;
	/** The class of a SECTION, null otherwise. */
	parentId: number | null;
	label: string;
	sublabel: string;
}

/** Top-bar search across every campus the caller may see. The year only affects classes and sections. */
export function globalSearch(query: string, academicYearId: number | null): Promise<GlobalSearchResult[]> {
	const params = new URLSearchParams({ q: query });
	if (academicYearId !== null) params.set("academicYearId", String(academicYearId));
	return api.get<GlobalSearchResult[]>(`/api/v1/search?${params.toString()}`);
}
