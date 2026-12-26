import { api } from "./client";
import type { LeaveCreditMethod } from "./leaveTypes";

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
	/** False when nobody has set an allocation yet; an allocation of 0 days is true. */
	allocationSet: boolean;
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
	leaveTypes: { id: number; code: string; name: string; defaultAnnualDays: number | null; status: string; isUnpaid: boolean; creditMethod?: LeaveCreditMethod }[];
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

export interface LeaveCreditHistory {
	allocatedDays: number;
	/** Days that are not monthly credits: set or changed by HR (negative when HR took days away). */
	otherDays: number;
	/** month is its first day, yyyy-mm-dd. A month at the maximum balance has 0 days. */
	credits: { month: string; days: number }[];
}

export function getLeaveCreditHistory(staffProfileId: number, leaveTypeId: number, academicYearId: number): Promise<LeaveCreditHistory> {
	return api.get<LeaveCreditHistory>(
		`/api/v1/hr/leave-balances/staff/${staffProfileId}/credits?leaveTypeId=${leaveTypeId}&academicYearId=${academicYearId}`,
	);
}

export function bulkAllocateLeaveBalance(request: BulkAllocateLeaveBalanceRequest): Promise<BulkAllocateLeaveBalanceResponse> {
	return api.post<BulkAllocateLeaveBalanceResponse>("/api/v1/hr/leave-balances/bulk", request);
}

/** Gives the staff the default annual days of every leave type they have no allocation for; existing ones are untouched. */
export function applyDefaultLeaveDays(request: { staffProfileIds: number[]; academicYearId: number }): Promise<{
	academicYearId: number;
	staffUpdated: number;
	allocationsAdded: number;
}> {
	return api.post("/api/v1/hr/leave-balances/apply-defaults", request);
}

/** The leave types whose default days this person is still missing. */
export function missingDefaults(leaveTypes: LeaveBalanceOverview["leaveTypes"], staff: StaffLeaveBalances): LeaveBalanceOverview["leaveTypes"] {
	return leaveTypes.filter(
		(t) => t.status === "ACTIVE" && t.defaultAnnualDays !== null && !staff.balances.find((b) => b.leaveTypeId === t.id)?.allocationSet,
	);
}
