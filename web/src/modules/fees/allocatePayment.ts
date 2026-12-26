import type { InvoiceResponse } from "../../api/invoices";
import type { AllocationEntry } from "../../api/payments";

const paise = (amount: number) => Math.round(amount * 100);

export function outstandingTotal(invoices: InvoiceResponse[]): number {
	return invoices.reduce((sum, invoice) => sum + paise(invoice.outstanding), 0) / 100;
}

/** Spreads a payment over the invoices, earliest due first, never more than each one owes. Worked in paise so the parts
 * always add up to the payment. Invoices the money does not reach are left out. */
export function allocatePayment(amount: number, invoices: InvoiceResponse[]): AllocationEntry[] {
	let left = paise(amount);
	const entries: AllocationEntry[] = [];
	for (const invoice of [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id)) {
		const part = Math.min(left, paise(invoice.outstanding));
		if (part <= 0) continue;
		entries.push({ invoiceId: invoice.id, amount: part / 100 });
		left -= part;
	}
	return entries;
}
