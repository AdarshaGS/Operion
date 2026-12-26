import { api } from "./client";

export interface AttendanceClassRow {
	sectionId: number;
	schoolClassId: number;
	className: string;
	sectionName: string;
	classLabel: string;
	teacher: string | null;
	enrolled: number;
	present: number;
	absent: number;
	late: number;
	marked: number;
	ratePercent: number;
	status: "RECORDED" | "PENDING";
	registerStatus: "DRAFT" | "SUBMITTED" | "LOCKED" | null;
}

export interface AttendanceActivity {
	kind: "RECORDED" | "PENDING" | "STAFF";
	title: string;
	detail: string;
	at: string | null;
}

export interface AttendanceOverviewResponse {
	date: string;
	studentsEnrolled: number;
	present: number;
	absent: number;
	late: number;
	classesNotRecorded: number;
	classesTotal: number;
	classes: AttendanceClassRow[];
	activity: AttendanceActivity[];
}

export function getAttendanceOverview(date: string, campusId?: number | null, academicYearId?: number | null): Promise<AttendanceOverviewResponse> {
	const params = new URLSearchParams({ date });
	if (campusId != null) params.set("campusId", String(campusId));
	if (academicYearId != null) params.set("academicYearId", String(academicYearId));
	return api.get<AttendanceOverviewResponse>(`/api/v1/attendance/overview?${params.toString()}`);
}

export interface LockSubmittedRegistersResponse {
	date: string;
	lockedCount: number;
	skippedCount: number;
}

/** Admin shortcut - locks every SUBMITTED register of the day within the optional campus / academic year. */
export function lockSubmittedRegisters(date: string, campusId?: number | null, academicYearId?: number | null): Promise<LockSubmittedRegistersResponse> {
	return api.post<LockSubmittedRegistersResponse>("/api/v1/attendance/registers/lock-submitted", {
		date,
		campusId: campusId ?? null,
		academicYearId: academicYearId ?? null,
	});
}

export interface SubmitDraftRegistersResponse {
	date: string;
	submittedCount: number;
	skippedCount: number;
}

/** Submits every marked DRAFT register of the day that the caller may mark. Classes nobody has marked stay pending. */
export function submitDraftRegisters(date: string, campusId?: number | null, academicYearId?: number | null): Promise<SubmitDraftRegistersResponse> {
	return api.post<SubmitDraftRegistersResponse>("/api/v1/attendance/registers/submit-drafts", {
		date,
		campusId: campusId ?? null,
		academicYearId: academicYearId ?? null,
	});
}
