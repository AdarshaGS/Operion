import { api } from "./client";

export interface AllocateLeaveBalanceRequest {
	staffProfileId: number;
	leaveTypeId: number;
	academicYearId: number;
	allocatedDays: number;
}

export interface LeaveBalanceResponse {
	staffProfileId: number;
	leaveTypeId: number;
	academicYearId: number;
	allocatedDays: number;
	remainingDays: number;
}

export function allocateLeaveBalance(request: AllocateLeaveBalanceRequest): Promise<LeaveBalanceResponse> {
	return api.post<LeaveBalanceResponse>("/api/v1/hr/leave-balances", request);
}

export function getLeaveBalance(staffProfileId: number, leaveTypeId: number, academicYearId: number): Promise<LeaveBalanceResponse> {
	return api.get<LeaveBalanceResponse>(
		`/api/v1/hr/leave-balances?staffProfileId=${staffProfileId}&leaveTypeId=${leaveTypeId}&academicYearId=${academicYearId}`,
	);
}

export interface LeaveTypeBalance {
	leaveTypeId: number;
	allocatedDays: number;
	/** Approved days. */
	usedDays: number;
	/** Requested, not yet decided. Not deducted from remaining until approved. */
	pendingDays: number;
	remainingDays: number;
}

export interface StaffLeaveBalances {
	staffProfileId: number;
	personName: string;
	employeeCode: string;
	departmentId: number | null;
	departmentName: string | null;
	status: string;
	balances: LeaveTypeBalance[];
}

export interface LeaveBalanceOverview {
	academicYearId: number;
	leaveTypes: { id: number; code: string; name: string; defaultAnnualDays: number | null; status: string; isUnpaid: boolean }[];
	staff: StaffLeaveBalances[];
}

export interface BulkAllocateLeaveBalanceRequest {
	staffProfileIds: number[];
	leaveTypeId: number;
	academicYearId: number;
	allocatedDays: number;
}

export interface BulkAllocateLeaveBalanceResponse {
	leaveTypeId: number;
	academicYearId: number;
	allocatedDays: number;
	allocatedCount: number;
	staffProfileIds: number[];
}

export function getLeaveBalanceOverview(academicYearId?: number, departmentId?: number): Promise<LeaveBalanceOverview> {
	const params = new URLSearchParams();
	if (academicYearId) params.set("academicYearId", String(academicYearId));
	if (departmentId) params.set("departmentId", String(departmentId));
	const query = params.toString();
	return api.get<LeaveBalanceOverview>(`/api/v1/hr/leave-balances/overview${query ? `?${query}` : ""}`);
}

export function getStaffLeaveBalances(staffProfileId: number, academicYearId?: number): Promise<LeaveBalanceOverview> {
	return api.get<LeaveBalanceOverview>(
		`/api/v1/hr/leave-balances/staff/${staffProfileId}${academicYearId ? `?academicYearId=${academicYearId}` : ""}`,
	);
}

export function bulkAllocateLeaveBalance(request: BulkAllocateLeaveBalanceRequest): Promise<BulkAllocateLeaveBalanceResponse> {
	return api.post<BulkAllocateLeaveBalanceResponse>("/api/v1/hr/leave-balances/bulk", request);
}
