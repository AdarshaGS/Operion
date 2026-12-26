import { api, ApiError } from "./client";

export interface StudentMarkEntry {
	studentEnrollmentId: number;
	status: string;
	excused: boolean;
	remarks: string | null;
}

export interface MarkAttendanceRequest {
	attendanceDate: string;
	marks: StudentMarkEntry[];
}

export interface ClassAttendanceRegisterResponse {
	id: number;
	academicYearId: number;
	sectionId: number;
	attendanceDate: string;
	registerStatus: string;
}

export interface StudentAttendanceResponse {
	id: number;
	studentEnrollmentId: number;
	academicYearId: number;
	schoolClassId: number;
	sectionId: number;
	attendanceDate: string;
	attendanceStatus: string;
	excused: boolean;
	remarks: string | null;
	markedBy: number | null;
	markedAt: string;
	correctedBy: number | null;
	correctedAt: string | null;
}

export interface AttendanceCorrectionResponse {
	id: number;
	previousStatus: string;
	newStatus: string;
	reason: string;
	correctedBy: number | null;
	correctedAt: string;
}

export interface MonthlyAttendanceSummaryResponse {
	totalMarkedDays: number;
	presentCount: number;
	absentCount: number;
	lateCount: number;
	halfDayCount: number;
	leaveCount: number;
	percentage: number;
}

export interface AttendanceRegisterResponse {
	register: ClassAttendanceRegisterResponse;
	entries: StudentAttendanceResponse[];
}

/** Which sections the caller may mark: ALL, OWN (homeroom sections in sectionIds) or NONE. */
export interface MarkableSectionsResponse {
	scope: "ALL" | "OWN" | "NONE";
	sectionIds: number[];
	schoolClassIds: number[];
}

export function getMarkableSections(): Promise<MarkableSectionsResponse> {
	return api.get<MarkableSectionsResponse>("/api/v1/attendance/markable-sections");
}

export function markAttendance(sectionId: number, request: MarkAttendanceRequest): Promise<AttendanceRegisterResponse> {
	return api.post<AttendanceRegisterResponse>(`/api/v1/attendance/sections/${sectionId}/register`, request);
}

/** Returns null (rather than letting the 404 propagate) when no register exists yet for
 * that section+date - the caller uses that to switch into "fresh marking" mode. */
export async function getRegister(sectionId: number, date: string): Promise<AttendanceRegisterResponse | null> {
	try {
		return await api.get<AttendanceRegisterResponse>(`/api/v1/attendance/sections/${sectionId}/register?date=${date}`);
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) return null;
		throw err;
	}
}

export function submitRegister(registerId: number): Promise<AttendanceRegisterResponse> {
	return api.post<AttendanceRegisterResponse>(`/api/v1/attendance/register/${registerId}/submit`);
}

export function lockRegister(registerId: number): Promise<AttendanceRegisterResponse> {
	return api.post<AttendanceRegisterResponse>(`/api/v1/attendance/register/${registerId}/lock`);
}

export function unlockRegister(registerId: number): Promise<AttendanceRegisterResponse> {
	return api.post<AttendanceRegisterResponse>(`/api/v1/attendance/register/${registerId}/unlock`);
}

export function correctAttendance(attendanceId: number, newStatus: string, reason: string): Promise<StudentAttendanceResponse> {
	return api.patch<StudentAttendanceResponse>(`/api/v1/attendance/students/${attendanceId}`, { newStatus, reason });
}

export function getCorrections(attendanceId: number): Promise<AttendanceCorrectionResponse[]> {
	return api.get<AttendanceCorrectionResponse[]>(`/api/v1/attendance/students/${attendanceId}/corrections`);
}

export function getMonthlySummary(enrollmentId: number, year: number, month: number): Promise<MonthlyAttendanceSummaryResponse> {
	return api.get<MonthlyAttendanceSummaryResponse>(
		`/api/v1/attendance/enrollments/${enrollmentId}/summary?year=${year}&month=${month}`,
	);
}

/** Per-day attendance rows for one enrollment between two ISO dates (inclusive). */
export function getStudentAttendanceHistory(enrollmentId: number, from: string, to: string): Promise<StudentAttendanceResponse[]> {
	return api.get<StudentAttendanceResponse[]>(`/api/v1/attendance/enrollments/${enrollmentId}?from=${from}&to=${to}`);
}

export interface StaffAttendanceResponse {
	id: number;
	personId: number;
	campusId: number;
	attendanceDate: string;
	attendanceStatus: string;
	checkInTime: string | null;
	checkOutTime: string | null;
	remarks: string | null;
}

export interface CheckInStaffRequest {
	personId: number;
	campusId: number;
	attendanceDate: string;
	status: string;
	checkInTime: string | null;
	remarks: string | null;
}

export function listStaffAttendance(campusId: number, date: string): Promise<StaffAttendanceResponse[]> {
	return api.get<StaffAttendanceResponse[]>(`/api/v1/attendance/staff?campusId=${campusId}&date=${date}`);
}

export function markStaffAttendance(request: CheckInStaffRequest): Promise<StaffAttendanceResponse> {
	return api.post<StaffAttendanceResponse>("/api/v1/attendance/staff", request);
}

export interface StaffRosterRow {
	personId: number;
	name: string;
	employeeCode: string;
	designation: string;
	attendance: StaffAttendanceResponse | null;
}

export interface BulkStaffMark {
	personId: number;
	status: string;
	checkInTime: string | null;
	remarks: string | null;
}

/** Teaching staff of the campus/year with that day's attendance row (null until marked). */
export function getStaffRoster(campusId: number, academicYearId: number, date: string): Promise<StaffRosterRow[]> {
	return api.get<StaffRosterRow[]>(
		`/api/v1/attendance/staff/roster?campusId=${campusId}&academicYearId=${academicYearId}&date=${date}`,
	);
}

export interface AttendanceDayStatus {
	date: string;
	/** false on a holiday or weekly off: the backend refuses staff attendance that day. */
	working: boolean;
	kind: "HOLIDAY" | "WEEKLY_OFF" | null;
	label: string | null;
}

export function getAttendanceDayStatus(campusId: number, date: string): Promise<AttendanceDayStatus> {
	return api.get<AttendanceDayStatus>(`/api/v1/attendance/staff/day-status?campusId=${campusId}&date=${date}`);
}

/** All-or-nothing: one already-marked person rejects the whole batch. */
export function markStaffAttendanceBulk(request: {
	campusId: number;
	attendanceDate: string;
	marks: BulkStaffMark[];
}): Promise<StaffAttendanceResponse[]> {
	return api.post<StaffAttendanceResponse[]>("/api/v1/attendance/staff/bulk", request);
}

export function checkOutStaff(attendanceId: number, checkOutTime: string): Promise<StaffAttendanceResponse> {
	return api.patch<StaffAttendanceResponse>(`/api/v1/attendance/staff/${attendanceId}/check-out`, { checkOutTime });
}

// ---- Period-wise attendance (only when the organisation has it turned on) ----

export interface PeriodSlotResponse {
	sectionId: number;
	sectionLabel: string;
	date: string;
	periodId: number;
	ordinal: number;
	periodLabel: string;
	startTime: string;
	endTime: string;
	subjectId: number;
	subjectName: string;
	teacherPersonId: number;
	teacherName: string;
	substituted: boolean;
	registerId: number | null;
	registerStatus: "NOT_STARTED" | "DRAFT" | "SUBMITTED";
}

export interface PeriodRosterEntry {
	studentEnrollmentId: number;
	studentId: number;
	rollNumber: number | null;
	studentName: string;
	status: string | null;
	remark: string | null;
}

export interface PeriodRosterResponse {
	period: PeriodSlotResponse;
	students: PeriodRosterEntry[];
}

export interface SubjectPercentageRow {
	studentEnrollmentId: number;
	rollNumber: number | null;
	studentName: string;
	subjectId: number;
	subjectName: string;
	totalPeriods: number;
	presentPeriods: number;
	percentage: number;
}

const periodPath = (sectionId: number, date: string, periodId: number) =>
	`/api/v1/attendance/period-registers/${sectionId}/${encodeURIComponent(date)}/${periodId}`;

export function getPeriodAttendanceMode(): Promise<{ enabled: boolean }> {
	return api.get<{ enabled: boolean }>("/api/v1/attendance/period-mode");
}

export function listPeriodSlots(sectionId: number, date: string): Promise<PeriodSlotResponse[]> {
	return api.get<PeriodSlotResponse[]>(`/api/v1/attendance/period-registers?sectionId=${sectionId}&date=${encodeURIComponent(date)}`);
}

export function listMyPeriods(date: string): Promise<PeriodSlotResponse[]> {
	return api.get<PeriodSlotResponse[]>(`/api/v1/attendance/my-periods?date=${encodeURIComponent(date)}`);
}

export function getPeriodRoster(sectionId: number, date: string, periodId: number): Promise<PeriodRosterResponse> {
	return api.get<PeriodRosterResponse>(periodPath(sectionId, date, periodId));
}

export function savePeriodMarks(
	sectionId: number,
	date: string,
	periodId: number,
	marks: { studentEnrollmentId: number; status: string; remark: string | null }[],
): Promise<PeriodRosterResponse> {
	return api.put<PeriodRosterResponse>(periodPath(sectionId, date, periodId), { marks });
}

export function submitPeriodRegister(sectionId: number, date: string, periodId: number): Promise<PeriodRosterResponse> {
	return api.post<PeriodRosterResponse>(`${periodPath(sectionId, date, periodId)}/submit`);
}

export function getSubjectPercentages(sectionId: number, from: string, to: string): Promise<SubjectPercentageRow[]> {
	return api.get<SubjectPercentageRow[]>(
		`/api/v1/attendance/reports/subject-percentage?sectionId=${sectionId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
	);
}
