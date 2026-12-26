import { api, downloadFile } from "./client";

export interface AllocationEntry {
	invoiceId: number;
	amount: number;
}

export interface RecordPaymentRequest {
	academicYearId: number;
	amount: number;
	paymentMethod: string;
	paymentDate: string;
	remarks?: string | null;
	allocations: AllocationEntry[];
	paymentReference?: string | null;
	paymentBankName?: string | null;
}

export interface PaymentResponse {
	id: number;
	academicYearId: number;
	receiptNumber: string;
	amount: number;
	paymentMethod: string;
	paymentDate: string;
	status: string;
	remarks: string | null;
	paymentReference: string | null;
	paymentBankName: string | null;
}

export function recordPayment(request: RecordPaymentRequest): Promise<PaymentResponse> {
	return api.post<PaymentResponse>("/api/v1/fees/payments", request);
}

export function listPayments(studentEnrollmentId: number): Promise<PaymentResponse[]> {
	return api.get<PaymentResponse[]>(`/api/v1/fees/payments?studentEnrollmentId=${studentEnrollmentId}`);
}

export function bouncePayment(paymentId: number): Promise<PaymentResponse> {
	return api.post<PaymentResponse>(`/api/v1/fees/payments/${paymentId}/bounce`);
}

/** A cleared payment that still holds money for one student. */
export interface HeldPaymentResponse {
	paymentId: number;
	receiptNumber: string;
	paymentDate: string;
	paymentMethod: string;
	/** What it still holds for this student. */
	remaining: number;
	/** What it still holds in all; more than `remaining` when it also paid for a sibling (`shared`). */
	paymentRemaining: number;
	shared: boolean;
}

export function listHeldPayments(studentEnrollmentId: number): Promise<HeldPaymentResponse[]> {
	return api.get<HeldPaymentResponse[]>(`/api/v1/fees/payments/held?studentEnrollmentId=${studentEnrollmentId}`);
}

/** Voids a cleared payment entered by mistake. Reverses the books only - a gateway (ONLINE) payment's money is not returned. */
export function cancelPayment(paymentId: number, reason: string, approvedBy: number): Promise<PaymentResponse> {
	return api.post<PaymentResponse>(`/api/v1/fees/payments/${paymentId}/cancel`, { reason, approvedBy });
}

/** The receipt PDF. The first office download is the original; later ones print as DUPLICATE. */
export function downloadReceipt(paymentId: number, receiptNumber: string): Promise<void> {
	return downloadFile(`/api/v1/fees/payments/${paymentId}/receipt.pdf`, `receipt-${receiptNumber}.pdf`);
}
