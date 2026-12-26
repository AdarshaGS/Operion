import { platformApi, platformFetch, PlatformApiError } from "./platformClient";

export type InvoiceDocumentType = "INVOICE" | "CREDIT_NOTE";
export type InvoiceStatus = "DRAFT" | "ISSUED" | "PAID" | "CANCELLED";

export interface InvoiceLine {
	lineNo: number;
	description: string;
	sac: string | null;
	quantity: number;
	unitPrice: number;
	discount: number | null;
	gstRate: number;
	taxableValue: number;
	cgst: number;
	sgst: number;
	igst: number;
	lineTotal: number;
}

/** Supplier / recipient snapshots are frozen at issue time; their exact fields are server-defined,
 * so they are read loosely and only the common ones are displayed. */
export interface PartySnapshot {
	legalName?: string | null;
	name?: string | null;
	tradeName?: string | null;
	gstin?: string | null;
	pan?: string | null;
	address?: string | null;
	addressLine1?: string | null;
	addressLine2?: string | null;
	city?: string | null;
	state?: string | null;
	stateName?: string | null;
	stateCode?: string | null;
	pincode?: string | null;
	email?: string | null;
	phone?: string | null;
	[key: string]: unknown;
}

export interface PlatformInvoiceResponse {
	id: number;
	organisationId: number;
	subscriptionId: number;
	periodStart: string;
	periodEnd: string;
	studentCountAtBilling: number;
	amount: number;
	status: InvoiceStatus | string;
	issuedAt: string;
	dueDate: string;
	paidAt: string | null;
	documentType: InvoiceDocumentType | string;
	invoiceNumber: string | null;
	legacy: boolean;
	financialYear: string | null;
	invoiceDate: string | null;
	placeOfSupply: string | null;
	placeOfSupplyName: string | null;
	supplyType: string | null;
	currency: string | null;
	taxableTotal: number | null;
	cgstTotal: number | null;
	sgstTotal: number | null;
	igstTotal: number | null;
	roundOff: number | null;
	amountInWords: string | null;
	version: number;
	poNumber: string | null;
	notes: string | null;
	originalInvoiceId: number | null;
	originalInvoiceNumber: string | null;
	correctedFromId: number | null;
	cancelReason: string | null;
	cancelledAt: string | null;
	/** Null on list responses; present on single-document reads. */
	lines: InvoiceLine[] | null;
	supplier: PartySnapshot | null;
	recipient: PartySnapshot | null;
}

export interface GenerateInvoiceRequest {
	periodStart: string;
	periodEnd: string;
	dueDate: string;
	/** Required, greater than zero; billed as entered, before GST. */
	amount: number;
}

export interface InvoiceLineInput {
	description: string;
	sac: string;
	quantity: number;
	unitPrice: number;
	discount: number;
	gstRate: number;
}

export interface SaveDraftRequest {
	periodStart: string;
	periodEnd: string;
	dueDate: string | null;
	poNumber: string | null;
	notes: string | null;
	lines: InvoiceLineInput[];
	version: number;
}

export interface CorrectionResponse {
	creditNote: PlatformInvoiceResponse;
	newDraft: PlatformInvoiceResponse;
}

export interface InvoiceListFilter {
	type?: InvoiceDocumentType;
	status?: InvoiceStatus;
}

const BASE = "/api/v1/platform";

export function listInvoices(organisationId: number): Promise<PlatformInvoiceResponse[]> {
	return platformApi.get<PlatformInvoiceResponse[]>(`${BASE}/organisations/${organisationId}/invoices`);
}

export function generateInvoice(organisationId: number, request: GenerateInvoiceRequest): Promise<PlatformInvoiceResponse> {
	return platformApi.post<PlatformInvoiceResponse>(`${BASE}/organisations/${organisationId}/invoices/generate`, request);
}

export function markInvoicePaid(id: number): Promise<PlatformInvoiceResponse> {
	return platformApi.post<PlatformInvoiceResponse>(`${BASE}/invoices/${id}/mark-paid`, {});
}

export function listAllInvoices(filter: InvoiceListFilter = {}): Promise<PlatformInvoiceResponse[]> {
	const params = new URLSearchParams();
	if (filter.type) params.set("type", filter.type);
	if (filter.status) params.set("status", filter.status);
	const query = params.toString();
	return platformApi.get<PlatformInvoiceResponse[]>(`${BASE}/invoices${query ? `?${query}` : ""}`);
}

export function getInvoice(id: number): Promise<PlatformInvoiceResponse> {
	return platformApi.get<PlatformInvoiceResponse>(`${BASE}/invoices/${id}`);
}

export function saveInvoiceDraft(id: number, request: SaveDraftRequest): Promise<PlatformInvoiceResponse> {
	return platformApi.put<PlatformInvoiceResponse>(`${BASE}/invoices/${id}`, request);
}

export function deleteInvoiceDraft(id: number): Promise<void> {
	return platformApi.delete(`${BASE}/invoices/${id}`);
}

export function issueInvoice(id: number): Promise<PlatformInvoiceResponse> {
	return platformApi.post<PlatformInvoiceResponse>(`${BASE}/invoices/${id}/issue`, {});
}

export function correctInvoice(id: number, reason: string): Promise<CorrectionResponse> {
	return platformApi.post<CorrectionResponse>(`${BASE}/invoices/${id}/correct`, { reason });
}

/** Downloads the PDF through the authenticated client (a plain link would carry no bearer token)
 * and saves it using the server's filename, falling back to the invoice number. */
export async function downloadInvoicePdf(invoice: Pick<PlatformInvoiceResponse, "id" | "invoiceNumber">): Promise<void> {
	const response = await platformFetch(`${BASE}/invoices/${invoice.id}/pdf`);
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new PlatformApiError(response.status, body?.error ?? `Request failed with status ${response.status}`);
	}
	const blob = await response.blob();
	const filename = filenameFromDisposition(response.headers.get("Content-Disposition")) ?? fallbackFilename(invoice);
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}

export function filenameFromDisposition(header: string | null): string | null {
	if (!header) return null;
	const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
	if (star) {
		try {
			return decodeURIComponent(star[1].trim());
		} catch {
			// fall through to the plain filename
		}
	}
	const plain = /filename="?([^";]+)"?/i.exec(header);
	return plain ? plain[1].trim() : null;
}

function fallbackFilename(invoice: Pick<PlatformInvoiceResponse, "id" | "invoiceNumber">): string {
	const base = invoice.invoiceNumber ? invoice.invoiceNumber.replace(/\//g, "-") : `invoice-${invoice.id}`;
	return `${base}.pdf`;
}
