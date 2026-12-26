import { api, type PageResponse } from "./client";
import type { CreateStudentRequest, StudentResponse } from "./students";

export interface CreateApplicantRequest {
	personId: number;
	inquiryDate: string;
	source?: string | null;
	notes?: string | null;
	/** Optional year the applicant is applying for; must belong to the organisation. */
	targetAcademicYearId?: number | null;
	/** Optional at enquiry, but a name and phone are needed before the applicant can be verified. */
	guardianName?: string | null;
	guardianPhone?: string | null;
	guardianEmail?: string | null;
}

export interface ApplicantResponse {
	id: number;
	personId: number;
	inquiryDate: string;
	source: string | null;
	notes: string | null;
	status: string;
}

/** Same admission fields as CreateStudentRequest, minus personId - convert() already
 * knows the applicant's own Person. */
export type ConvertApplicantRequest = Omit<CreateStudentRequest, "personId"> & {
	/** Optional: with a section, approval also enrols the student and applies the class fees. Year defaults to the current one. */
	academicYearId?: number | null;
	sectionId?: number | null;
	rollNumber?: number | null;
};

/** The admitted student (flattened) plus, when a section was given, the enrolment and the fee names applied. */
export type ConvertApplicantResponse = StudentResponse & {
	enrollment: { id: number; academicYearId: number; sectionId: number } | null;
	feesApplied: string[];
};

export function inquireApplicant(request: CreateApplicantRequest): Promise<ApplicantResponse> {
	return api.post<ApplicantResponse>("/api/v1/applicants", request);
}

export function listApplicants(): Promise<ApplicantResponse[]> {
	// The list endpoint is paged now (#219); this legacy caller only wants the first page of INQUIRY rows.
	return api.get<PageResponse<ApplicantResponse>>("/api/v1/applicants?status=ENQUIRY&size=100").then((page) => page.content);
}

export function rejectApplicant(id: number): Promise<ApplicantResponse> {
	return api.post<ApplicantResponse>(`/api/v1/applicants/${id}/reject`);
}

export function convertApplicant(id: number, request: ConvertApplicantRequest): Promise<ConvertApplicantResponse> {
	return api.post<ConvertApplicantResponse>(`/api/v1/applicants/${id}/convert`, request);
}
