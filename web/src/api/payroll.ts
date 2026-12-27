import { api } from "./client";

export type ComponentType = "EARNING" | "DEDUCTION";
export type CalculationBasis = "FLAT" | "PERCENT_OF_BASIC";

export interface SalaryComponentResponse {
	id: number;
	name: string;
	type: ComponentType;
	calculationBasis: CalculationBasis;
	status: "ACTIVE" | "INACTIVE";
}

export interface CreateSalaryComponentRequest {
	name: string;
	type: ComponentType;
	calculationBasis: CalculationBasis;
}

export interface SalaryStructureLineResponse {
	componentId: number;
	componentName: string;
	type: ComponentType;
	calculationBasis: CalculationBasis;
	value: number;
}

export interface SalaryStructureResponse {
	id: number;
	staffProfileId: number;
	effectiveFrom: string;
	basicAmount: number;
	lines: SalaryStructureLineResponse[];
	/** First of the month arrears are owed from; null when this revision carries none. */
	arrearsFromMonth: string | null;
	arrearsSettled: boolean;
}

export interface CreateSalaryStructureRequest {
	effectiveFrom: string;
	basicAmount: number;
	lines: { componentId: number; value: number }[];
	/** Pay the difference for past months since effectiveFrom, in the first run after saving. */
	payArrears?: boolean;
}

export type PayrollRunStatus = "DRAFT" | "SUBMITTED" | "FINALIZED" | "SUPERSEDED";

export interface PayslipLineResponse {
	id: number;
	label: string;
	type: ComponentType;
	source: "BASIC" | "STRUCTURE" | "ADJUSTMENT" | "LOAN" | "ARREARS" | "STATUTORY" | "TDS";
	amount: number;
	/** ARREARS lines: the per-month breakdown, e.g. "Apr 2026: 1,200.00; May 2026: 1,200.00". */
	note: string | null;
}

export type PaymentStatus = "UNPAID" | "PAID";
export type PaymentMode = "BANK_TRANSFER" | "CASH" | "CHEQUE";

export interface PayslipResponse {
	id: number;
	payrollRunId: number;
	payYear: number;
	payMonth: number;
	runStatus: PayrollRunStatus;
	staffProfileId: number;
	employeeCode: string;
	staffName: string;
	designationName: string | null;
	departmentName: string | null;
	teacher: boolean;
	basicAmount: number;
	grossEarnings: number;
	totalDeductions: number;
	netPay: number;
	paymentStatus: PaymentStatus;
	/** ISO date (yyyy-mm-dd). */
	paidOn: string | null;
	paymentMode: PaymentMode | null;
	paymentReference: string | null;
	/** Correction runs only: what was already paid on the payslip this one replaces. */
	previouslyPaidAmount: number | null;
	previouslyPaidOn: string | null;
	previouslyPaidReference: string | null;
	/** 0 once paid; otherwise net minus previouslyPaidAmount. */
	outstandingAmount: number;
	/** Overpayment against the corrected net (recovered outside the system); null when none. */
	recoverAmount: number | null;
	/** Joining/leaving proration; null on payslips generated before it existed. */
	calendarDays: number | null;
	payableDays: number | null;
	/** Loss-of-pay days already taken off payableDays; null on payslips generated before it existed. */
	unpaidDays: number | null;
	unpaidDaysSource: "AUTO" | "MANUAL" | null;
	unpaidDaysNote: string | null;
	arrearsAmount: number;
	/** Set when arrears were due but netted negative, so none were paid. */
	arrearsWarning: string | null;
	/** Employer contributions: information only, never part of net pay; null when PF/ESI did not apply. */
	employerPf: number | null;
	employerEsi: number | null;
	pfWage: number | null;
	esiWage: number | null;
	/** TDS working summary; null when TDS did not apply to this payslip. */
	tdsProjectedAnnualTax: number | null;
	tdsYtdBefore: number | null;
	lines: PayslipLineResponse[];
}

export interface PayrollTotals {
	count: number;
	gross: number;
	deductions: number;
	net: number;
}

export type SkipReason = "NO_SALARY_STRUCTURE" | "LEFT_WITHOUT_DATE";

export interface SkippedStaff {
	staffProfileId: number;
	employeeCode: string;
	name: string;
	reason: SkipReason;
}

export interface RunPreviewResponse {
	includedCount: number;
	skippedStaff: SkippedStaff[];
}

export interface StructureStaff {
	staffProfileId: number;
	employeeCode: string;
	name: string;
	hasStructure: boolean;
}

export interface BulkSalaryStructureRequest {
	staffProfileIds: number[];
	effectiveFrom: string;
	basicAmount: number;
	lines: { componentId: number; value: number }[];
	skipStaffWithStructure: boolean;
}

export interface BulkSalaryStructureResponse {
	created: number;
	skipped: { staffProfileId: number; reason: string }[];
}

export interface PayrollRunResponse {
	id: number;
	payYear: number;
	payMonth: number;
	status: PayrollRunStatus;
	supersedesRunId: number | null;
	finalizedAt: string | null;
	submittedBy: number | null;
	submittedAt: string | null;
	approvedBy: number | null;
	approvedAt: string | null;
	/** Latest return note; cleared when the run is re-submitted. */
	returnNote: string | null;
	submittedByCurrentUser: boolean;
	/** Org setting: the submitter may approve their own run, with a reason. */
	selfApprovalAllowed: boolean;
	payslipCount: number;
	paidCount: number;
	unpaidCount: number;
	teacherTotals: PayrollTotals;
	staffTotals: PayrollTotals;
	warnings: string[];
	/** Staff employed in the month with no payslip in this run (run detail only; empty on the list). */
	skippedStaff: SkippedStaff[];
	payslips: PayslipResponse[];
}

export function listSalaryComponents(): Promise<SalaryComponentResponse[]> {
	return api.get<SalaryComponentResponse[]>("/api/v1/payroll/components");
}

export function createSalaryComponent(request: CreateSalaryComponentRequest): Promise<SalaryComponentResponse> {
	return api.post<SalaryComponentResponse>("/api/v1/payroll/components", request);
}

export function changeSalaryComponentStatus(id: number, status: "ACTIVE" | "INACTIVE"): Promise<SalaryComponentResponse> {
	return api.post<SalaryComponentResponse>(`/api/v1/payroll/components/${id}/status`, { status });
}

export function listSalaryStructures(staffProfileId: number): Promise<SalaryStructureResponse[]> {
	return api.get<SalaryStructureResponse[]>(`/api/v1/hr/staff/${staffProfileId}/salary-structures`);
}

export function createSalaryStructure(staffProfileId: number, request: CreateSalaryStructureRequest): Promise<SalaryStructureResponse> {
	return api.post<SalaryStructureResponse>(`/api/v1/hr/staff/${staffProfileId}/salary-structures`, request);
}

export function listPayrollRuns(): Promise<PayrollRunResponse[]> {
	return api.get<PayrollRunResponse[]>("/api/v1/payroll/runs");
}

export function getPayrollRun(id: number): Promise<PayrollRunResponse> {
	return api.get<PayrollRunResponse>(`/api/v1/payroll/runs/${id}`);
}

export function generatePayrollRun(year: number, month: number): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>("/api/v1/payroll/runs", { year, month });
}

export function submitPayrollRun(id: number): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/submit`);
}

/** reason is required only when the approver submitted the run themselves (org setting). */
export function approvePayrollRun(id: number, reason?: string): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/approve`, { reason });
}

export function returnPayrollRun(id: number, note: string): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/return`, { note });
}

export function startPayrollCorrection(id: number): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/correct`);
}

/** Rebuilds a DRAFT run's payslips from current data (structure, statutory settings, loans, income tax), keeping adjustments. */
export function recalculatePayrollRun(id: number): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/recalculate`);
}

export function discardPayrollRun(id: number): Promise<void> {
	return api.delete<void>(`/api/v1/payroll/runs/${id}`);
}

export interface MarkRunPaidRequest {
	paidOn: string;
	mode: PaymentMode | null;
	referencePrefix?: string;
	/** Run finalized before payment recording existed: the mode may be left empty. */
	historical?: boolean;
}

export function markPayrollRunPaid(id: number, request: MarkRunPaidRequest): Promise<PayrollRunResponse> {
	return api.post<PayrollRunResponse>(`/api/v1/payroll/runs/${id}/mark-paid`, request);
}

export function markPayslipPaid(
	id: number,
	request: { paidOn: string; mode: PaymentMode; reference?: string },
): Promise<PayslipResponse> {
	return api.post<PayslipResponse>(`/api/v1/payroll/payslips/${id}/payment`, request);
}

export function markPayslipUnpaid(id: number): Promise<PayslipResponse> {
	return api.delete<PayslipResponse>(`/api/v1/payroll/payslips/${id}/payment`);
}

/** Manual loss-of-pay override on a DRAFT payslip (PAYROLL_MANAGE); the note is required. */
export function setPayslipUnpaidDays(id: number, request: { unpaidDays: number; note: string }): Promise<PayslipResponse> {
	return api.put<PayslipResponse>(`/api/v1/payroll/payslips/${id}/unpaid-days`, request);
}

/** Drops a manual override and restores the automatically calculated unpaid days. */
export function resetPayslipUnpaidDays(id: number): Promise<PayslipResponse> {
	return api.delete<PayslipResponse>(`/api/v1/payroll/payslips/${id}/unpaid-days`);
}

export function getPayslip(id: number): Promise<PayslipResponse> {
	return api.get<PayslipResponse>(`/api/v1/payroll/payslips/${id}`);
}

export function addPayslipAdjustment(
	id: number,
	request: { label: string; type: ComponentType; amount: number },
): Promise<PayslipResponse> {
	return api.post<PayslipResponse>(`/api/v1/payroll/payslips/${id}/adjustments`, request);
}

export function removePayslipAdjustment(lineId: number): Promise<PayslipResponse> {
	return api.delete<PayslipResponse>(`/api/v1/payroll/payslip-lines/${lineId}`);
}

/** Staff self-service (portal) - own finalized payslips only. */
export function getMyPayslips(): Promise<PayslipResponse[]> {
	return api.get<PayslipResponse[]>("/api/v1/me/payslips");
}

export function getMyPayslip(id: number): Promise<PayslipResponse> {
	return api.get<PayslipResponse>(`/api/v1/me/payslips/${id}`);
}

/** One line describing a correction payslip's settlement (previously paid / outstanding / to recover); null for an ordinary payslip. */
export function settlementText(slip: PayslipResponse, fmt: (amount: number) => string): string | null {
	if (slip.previouslyPaidAmount == null) {
		return null;
	}
	const base = `Previously paid ${fmt(slip.previouslyPaidAmount)}${slip.previouslyPaidOn ? ` on ${slip.previouslyPaidOn}` : ""}`;
	if (slip.recoverAmount != null) {
		return `${base}; ${fmt(slip.recoverAmount)} to recover (overpaid - recovery is handled outside the system)`;
	}
	if (slip.paymentStatus !== "PAID") {
		return `${base}; ${fmt(slip.outstandingAmount)} outstanding`;
	}
	return `${base}; nothing outstanding`;
}

export function previewPayrollRun(year: number, month: number): Promise<RunPreviewResponse> {
	return api.get<RunPreviewResponse>(`/api/v1/payroll/runs/preview?year=${year}&month=${month}`);
}

export function listStaffForStructures(): Promise<StructureStaff[]> {
	return api.get<StructureStaff[]>("/api/v1/payroll/salary-structures/staff");
}

/** One structure for many staff, all-or-nothing. Never pays arrears. */
export function bulkCreateSalaryStructures(request: BulkSalaryStructureRequest): Promise<BulkSalaryStructureResponse> {
	return api.post<BulkSalaryStructureResponse>("/api/v1/payroll/salary-structures/bulk", request);
}

export interface SalaryRaiseCandidate {
	staffProfileId: number;
	name: string;
	employeeCode: string | null;
	designation: string | null;
	currentBasic: number | null;
	currentEffectiveFrom: string | null;
	blockedReason: string | null;
}

export interface BulkSalaryRaiseRequest {
	effectiveFrom: string;
	payArrears: boolean;
	raises: { staffProfileId: number; currentBasic: number; newBasic: number }[];
}

export function listSalaryRaiseCandidates(campusId?: number | null): Promise<SalaryRaiseCandidate[]> {
	return api.get<SalaryRaiseCandidate[]>(`/api/v1/payroll/salary-structures/raise-candidates${campusId == null ? "" : `?campusId=${campusId}`}`);
}

/** General raise, not tied to an appraisal. All or nothing. */
export function bulkRaiseSalaries(request: BulkSalaryRaiseRequest): Promise<{ applied: number }> {
	return api.post<{ applied: number }>("/api/v1/payroll/salary-structures/bulk-raise", request);
}
