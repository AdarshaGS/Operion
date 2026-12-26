/** Admission-fee payment modes: backend enum code to display label. */
export const FEE_MODES: Record<string, string> = {
	CASH: "Cash",
	CHEQUE: "Cheque",
	CARD: "Card",
	UPI: "UPI",
	BANK_TRANSFER: "Bank transfer",
	OTHER: "Other",
};

/** Label for a mode code; unknown codes are title-cased rather than shown as a raw enum. */
export function feeModeLabel(code: string | null | undefined): string {
	if (!code) return "";
	return FEE_MODES[code] ?? code.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
