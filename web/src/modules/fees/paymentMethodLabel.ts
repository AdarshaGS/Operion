/** The methods staff can record a payment with. */
export const RECORDABLE_METHOD_LABEL: Record<string, string> = {
	CASH: "Cash",
	CHEQUE: "Cheque",
	UPI: "UPI",
	CARD: "Card",
	BANK_TRANSFER: "Bank transfer",
};

/** Also covers ONLINE, which only the payment gateway records. */
export function paymentMethodLabel(method: string): string {
	return method === "ONLINE" ? "Online" : (RECORDABLE_METHOD_LABEL[method] ?? method);
}

/** What each method's reference is called; cash has none. */
export const REFERENCE_LABEL: Record<string, string> = {
	UPI: "UTR number",
	CHEQUE: "Cheque number",
	BANK_TRANSFER: "Reference number",
	CARD: "Transaction ID",
};
