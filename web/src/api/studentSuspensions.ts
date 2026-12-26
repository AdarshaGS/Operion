import { api } from "./client";

export type SuspensionKind = "SUSPENSION" | "LONG_LEAVE";

export interface StudentSuspensionResponse {
	id: number;
	studentId: number;
	kind: SuspensionKind;
	fromDate: string;
	toDate: string | null;
	reason: string;
	approvedBy: number | null;
	endedOn: string | null;
	activeToday: boolean;
	createdAt: string;
}

export interface RecordSuspensionRequest {
	kind: SuspensionKind;
	fromDate: string;
	toDate?: string | null;
	reason: string;
}

export function listStudentSuspensions(studentId: number): Promise<StudentSuspensionResponse[]> {
	return api.get<StudentSuspensionResponse[]>(`/api/v1/students/${studentId}/suspensions`);
}

export function recordStudentSuspension(studentId: number, request: RecordSuspensionRequest): Promise<StudentSuspensionResponse> {
	return api.post<StudentSuspensionResponse>(`/api/v1/students/${studentId}/suspensions`, request);
}

export function endStudentSuspension(studentId: number, suspensionId: number, endedOn: string): Promise<StudentSuspensionResponse> {
	return api.post<StudentSuspensionResponse>(`/api/v1/students/${studentId}/suspensions/${suspensionId}/end`, { endedOn });
}

export function suspensionLabel(kind: SuspensionKind): string {
	return kind === "SUSPENSION" ? "Suspended" : "On leave";
}

export interface SuspendedStudentPrefill {
	studentEnrollmentId: number;
	studentId: number;
	kind: SuspensionKind;
	status: string;
	excused: boolean;
	remarks: string;
}

export function listSuspendedInSection(sectionId: number, date: string): Promise<SuspendedStudentPrefill[]> {
	return api.get<SuspendedStudentPrefill[]>(`/api/v1/attendance/sections/${sectionId}/suspended?date=${encodeURIComponent(date)}`);
}
