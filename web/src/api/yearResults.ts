import { api } from "./client";

export type YearResultOutcome = "PROMOTED" | "DETAINED" | "COMPLETED" | "NEEDS_REVIEW";
export type YearResultLockStatus = "NOT_FINALISED" | "FINALISED" | "REOPENED";

export interface YearResultResponse {
	id: number;
	enrollmentId: number;
	studentId: number;
	studentName: string | null;
	admissionNumber: string | null;
	computedOutcome: YearResultOutcome;
	overrideOutcome: YearResultOutcome | null;
	overrideReason: string | null;
	overrideAt: string | null;
	effectiveOutcome: YearResultOutcome;
	computedAt: string;
}

export interface SectionYearResultsResponse {
	sectionId: number;
	academicYearId: number;
	lockStatus: YearResultLockStatus;
	finalisedAt: string | null;
	reopenedAt: string | null;
	reopenReason: string | null;
	results: YearResultResponse[];
}

const base = "/api/v1/year-results";

export function computeYearResults(sectionId: number, academicYearId: number): Promise<SectionYearResultsResponse> {
	return api.post<SectionYearResultsResponse>(`${base}/sections/${sectionId}/compute?academicYearId=${academicYearId}`, {});
}

export function getYearResults(sectionId: number, academicYearId: number): Promise<SectionYearResultsResponse> {
	return api.get<SectionYearResultsResponse>(`${base}/sections/${sectionId}?academicYearId=${academicYearId}`);
}

export function overrideYearResult(id: number, outcome: YearResultOutcome, reason: string): Promise<YearResultResponse> {
	return api.put<YearResultResponse>(`${base}/${id}/override`, { outcome, reason });
}

export function finaliseYearResults(sectionId: number, academicYearId: number): Promise<SectionYearResultsResponse> {
	return api.post<SectionYearResultsResponse>(`${base}/sections/${sectionId}/finalise?academicYearId=${academicYearId}`, {});
}

export function unfinaliseYearResults(sectionId: number, academicYearId: number, reason: string): Promise<SectionYearResultsResponse> {
	return api.post<SectionYearResultsResponse>(`${base}/sections/${sectionId}/unfinalise?academicYearId=${academicYearId}`, { reason });
}
