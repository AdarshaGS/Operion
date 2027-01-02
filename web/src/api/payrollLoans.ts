import { api } from "./client";

export type StaffLoanType = "LOAN" | "ADVANCE";
export type StaffLoanStatus = "ACTIVE" | "CLOSED" | "CANCELLED";

export interface StaffLoanRecoveryResponse {
	id: number;
	payrollRunId: number;
	payslipId: number;
	amount: number;
	/** yyyy-mm-dd, first of the month recovered. */
	recoveryMonth: string;
}

export interface StaffLoanResponse {
	id: number;
	staffProfileId: number;
	staffName: string;
	employeeCode: string;
	/** null for a staff member with no campus. */
	campusId: number | null;
	loanType: StaffLoanType;
	principal: number;
	monthlyInstallment: number;
	/** yyyy-mm-dd, first of the month. */
	startMonth: string;
	status: StaffLoanStatus;
	recoveredAmount: number;
	outstanding: number;
	note: string | null;
	closeNote: string | null;
	createdAt: string;
	/** Empty on the list endpoint; filled by get/create/cancel/close. */
	recoveries: StaffLoanRecoveryResponse[];
}

export interface CreateStaffLoanRequest {
	staffProfileId: number;
	loanType: StaffLoanType;
	principal: number;
	monthlyInstallment: number;
	startMonth: string;
	note?: string | null;
}

export function listStaffLoans(filter: { staffProfileId?: number; status?: StaffLoanStatus } = {}): Promise<StaffLoanResponse[]> {
	const params = new URLSearchParams();
	if (filter.staffProfileId !== undefined) params.set("staffProfileId", String(filter.staffProfileId));
	if (filter.status) params.set("status", filter.status);
	const query = params.toString();
	return api.get<StaffLoanResponse[]>(`/api/v1/payroll/loans${query ? `?${query}` : ""}`);
}

export function getStaffLoan(id: number): Promise<StaffLoanResponse> {
	return api.get<StaffLoanResponse>(`/api/v1/payroll/loans/${id}`);
}

export function createStaffLoan(request: CreateStaffLoanRequest): Promise<StaffLoanResponse> {
	return api.post<StaffLoanResponse>("/api/v1/payroll/loans", request);
}

export function cancelStaffLoan(id: number): Promise<StaffLoanResponse> {
	return api.post<StaffLoanResponse>(`/api/v1/payroll/loans/${id}/cancel`);
}

export function closeStaffLoan(id: number, note: string): Promise<StaffLoanResponse> {
	return api.post<StaffLoanResponse>(`/api/v1/payroll/loans/${id}/close`, { note });
}
