import { api } from "./client";

export interface CreateSchoolClassRequest {
	academicYearId: number;
	campusId: number;
	gradeLevelId: number;
	displayName?: string | null;
}

export interface SchoolClassResponse {
	id: number;
	academicYearId: number;
	campusId: number;
	campusName: string;
	gradeLevelId: number;
	displayName: string | null;
	status: string;
}

export function createSchoolClass(request: CreateSchoolClassRequest): Promise<SchoolClassResponse> {
	return api.post<SchoolClassResponse>("/api/v1/school-classes", request);
}

export interface SchoolClassFilter {
	academicYearId?: number | null;
	campusId?: number | null;
}

/** Optional server-side narrowing; a bare number is the academic year (the original signature). */
export function listSchoolClasses(filter?: number | SchoolClassFilter): Promise<SchoolClassResponse[]> {
	const { academicYearId, campusId } = typeof filter === "number" ? { academicYearId: filter } : (filter ?? {});
	const params = new URLSearchParams();
	if (academicYearId) params.set("academicYearId", String(academicYearId));
	if (campusId) params.set("campusId", String(campusId));
	const query = params.toString();
	return api.get<SchoolClassResponse[]>(`/api/v1/school-classes${query ? `?${query}` : ""}`);
}

export function changeSchoolClassStatus(id: number, status: string): Promise<SchoolClassResponse> {
	return api.post<SchoolClassResponse>(`/api/v1/school-classes/${id}/status`, { status });
}

export function updateSchoolClassDisplayName(id: number, displayName: string | null): Promise<SchoolClassResponse> {
	return api.patch<SchoolClassResponse>(`/api/v1/school-classes/${id}`, { displayName });
}
