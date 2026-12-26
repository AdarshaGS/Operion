import { api } from "./client";

export interface RecordRefundRequest {
	paymentId: number;
	invoiceId: number;
	amount: number;
	reason: string;
	approvedBy: number;
	refundDate: string;
	/** False when the student no longer owes the refunded amount: the invoice is reduced by it too. */
	stillOwed: boolean;
	proofFileReference?: string | null;
	proofFileName?: string | null;
}

export interface RefundResponse {
	id: number;
	paymentId: number;
	invoiceId: number;
	amount: number;
	reason: string;
	approvedBy: number;
	refundDate: string;
	proofFileReference: string | null;
	proofFileName: string | null;
}

export function listRefunds(studentEnrollmentId: number): Promise<RefundResponse[]> {
	return api.get<RefundResponse[]>(`/api/v1/fees/refunds?studentEnrollmentId=${studentEnrollmentId}`);
}

export function recordRefund(request: RecordRefundRequest): Promise<RefundResponse> {
	return api.post<RefundResponse>("/api/v1/fees/refunds", request);
}

export interface RefundInFullRequest {
	paymentId: number;
	studentEnrollmentId: number;
	/** The amount shown to the user; the server refuses if it is no longer what the payment holds. */
	expectedAmount: number;
	reason: string;
	approvedBy: number;
	refundDate: string;
	stillOwed: boolean;
}

/** Refunds everything a payment still holds for one student, across all the invoices it paid. */
export function refundInFull(request: RefundInFullRequest): Promise<RefundResponse[]> {
	return api.post<RefundResponse[]>("/api/v1/fees/refunds/full", request);
}
