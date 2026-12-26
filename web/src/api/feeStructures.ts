import { api } from "./client";

export interface InstallmentEntry {
	installmentNumber: number;
	dueDate: string;
	amount: number;
}

export interface FeeStructureInstallmentResponse {
	id: number;
	installmentNumber: number;
	dueDate: string;
	amount: number;
}

export interface FeeStructureResponse {
	id: number;
	feeStructureGroupId: number;
	feeCategoryId: number;
	amount: number;
	status: string;
	installments: FeeStructureInstallmentResponse[];
	paymentFrequency: string;
	oneShotDiscountAmount: number | null;
	/** null on lines created before fees were applied by audience. */
	appliesTo: FeeAppliesTo | null;
}

export type FeeAppliesTo = "EVERYONE" | "CLASS" | "STUDENT";

export interface ApplyFeeRequest {
	academicYearId: number;
	feeCategoryId: number;
	amount: number;
	installments: InstallmentEntry[];
	appliesTo: FeeAppliesTo;
	schoolClassIds: number[];
	/** Student ids, not enrolment ids. */
	studentIds: number[];
	/** The top-bar campus; the server charges nobody outside it. Null = all campuses. */
	campusId: number | null;
	dryRun: boolean;
}

export type ApplyFeeClassStatus = "NEW" | "EXISTING" | "CONFLICT" | "FAILED";

export interface ApplyFeeClassResult {
	schoolClassId: number;
	classLabel: string;
	status: ApplyFeeClassStatus;
	studentsToCharge: number;
	alreadyCharged: number;
	message: string | null;
}

export interface ApplyFeeResponse {
	dryRun: boolean;
	studentsToCharge: number;
	alreadyCharged: number;
	totalAmount: number;
	classes: ApplyFeeClassResult[];
}

/** Needs FEE_STRUCTURE_MANAGE, FEE_ASSIGNMENT_MANAGE and FEE_INVOICE_MANAGE. dryRun=true only previews. */
export function applyFee(request: ApplyFeeRequest): Promise<ApplyFeeResponse> {
	return api.post<ApplyFeeResponse>("/api/v1/fees/structures/apply", request);
}

export function listFeeStructures(feeStructureGroupId: number): Promise<FeeStructureResponse[]> {
	return api.get<FeeStructureResponse[]>(`/api/v1/fees/structures?feeStructureGroupId=${feeStructureGroupId}`);
}
