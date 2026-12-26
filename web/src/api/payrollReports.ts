import { api, downloadFile } from "./client";

export interface ComponentTotal {
	label: string;
	type: "EARNING" | "DEDUCTION";
	total: number;
	count: number;
}

export interface DepartmentTotal {
	department: string;
	headcount: number;
	gross: number;
	deductions: number;
	net: number;
}

export interface MissingBankDetails {
	employeeCode: string;
	staffName: string;
}

export interface BankFilePreview {
	readyCount: number;
	missing: MissingBankDetails[];
}

export function getComponentSummary(runId: number): Promise<ComponentTotal[]> {
	return api.get<ComponentTotal[]>(`/api/v1/payroll/runs/${runId}/summary?groupBy=component`);
}

export function getDepartmentSummary(runId: number): Promise<DepartmentTotal[]> {
	return api.get<DepartmentTotal[]>(`/api/v1/payroll/runs/${runId}/summary?groupBy=department`);
}

export function getBankFilePreview(runId: number): Promise<BankFilePreview> {
	return api.get<BankFilePreview>(`/api/v1/payroll/runs/${runId}/bank-file/preview`);
}

export function downloadSalaryRegister(runId: number): Promise<void> {
	return downloadFile(`/api/v1/payroll/runs/${runId}/register.csv`, `salary-register-${runId}.csv`);
}

export function downloadBankFile(runId: number): Promise<void> {
	return downloadFile(`/api/v1/payroll/runs/${runId}/bank-file.csv`, `bank-transfer-${runId}.csv`);
}
