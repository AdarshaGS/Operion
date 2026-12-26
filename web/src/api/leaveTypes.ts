import { api } from "./client";

export type LeaveCreditMethod = "YEARLY" | "MONTHLY";

export interface CreateLeaveTypeRequest {
	code: string;
	name: string;
	defaultAnnualDays?: number | null;
	/** Unpaid leave: approved days are deducted from salary by payroll. */
	isUnpaid?: boolean;
	/** YEARLY (default): days are given for the year at once. MONTHLY: monthlyDays are added every month from creditFrom. */
	creditMethod?: LeaveCreditMethod;
	monthlyDays?: number | null;
	/** First day of the first month to credit, yyyy-mm-dd. */
	creditFrom?: string | null;
	maxBalance?: number | null;
}

export interface UpdateLeaveTypeRequest {
	name: string;
	defaultAnnualDays?: number | null;
	isUnpaid?: boolean;
	/** YEARLY (default): days are given for the year at once. MONTHLY: monthlyDays are added every month from creditFrom. */
	creditMethod?: LeaveCreditMethod;
	monthlyDays?: number | null;
	/** First day of the first month to credit, yyyy-mm-dd. */
	creditFrom?: string | null;
	maxBalance?: number | null;
}

export interface LeaveTypeResponse {
	id: number;
	code: string;
	name: string;
	defaultAnnualDays: number | null;
	status: string;
	isUnpaid: boolean;
	creditMethod: LeaveCreditMethod;
	monthlyDays: number | null;
	creditFrom: string | null;
	maxBalance: number | null;
}

export function createLeaveType(request: CreateLeaveTypeRequest): Promise<LeaveTypeResponse> {
	return api.post<LeaveTypeResponse>("/api/v1/hr/leave-types", request);
}

export function listLeaveTypes(): Promise<LeaveTypeResponse[]> {
	return api.get<LeaveTypeResponse[]>("/api/v1/hr/leave-types");
}

/** Removes an unused type; one with allocations or past leave is retired and its records kept. Refused while requests are pending. */
export function deleteLeaveType(id: number): Promise<void> {
	return api.delete<void>(`/api/v1/hr/leave-types/${id}`);
}

export function updateLeaveType(id: number, request: UpdateLeaveTypeRequest): Promise<LeaveTypeResponse> {
	return api.put<LeaveTypeResponse>(`/api/v1/hr/leave-types/${id}`, request);
}
