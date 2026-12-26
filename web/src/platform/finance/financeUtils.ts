import { PlatformApiError } from "../api/platformClient";
import type { CostType, PaymentMode } from "../api/finance";

export function inr(amount: number | null | undefined): string {
	if (amount === null || amount === undefined) return "—";
	const text = `₹${Math.abs(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
	return amount < 0 ? `−${text}` : text;
}

/** "2026-12-10" -> "10 Dec 2026". */
export function dateLabel(isoDate: string): string {
	const [y, m, d] = isoDate.split("-").map(Number);
	return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const COST_TYPE_LABEL: Record<CostType, string> = {
	SHARED_FIXED: "Shared fixed",
	PER_SCHOOL: "Per school",
	PER_STUDENT: "Per student",
};

export const COST_TYPE_HINT: Record<CostType, string> = {
	SHARED_FIXED: "Shared fixed – split across all schools",
	PER_SCHOOL: "Per school – each school adds this",
	PER_STUDENT: "Per student – grows with students",
};

export const COST_TYPES: CostType[] = ["SHARED_FIXED", "PER_SCHOOL", "PER_STUDENT"];

export const PAYMENT_MODE_LABEL: Record<PaymentMode, string> = {
	BANK_TRANSFER: "Bank transfer",
	UPI: "UPI",
	CARD: "Card",
	CASH: "Cash",
	CHEQUE: "Cheque",
	OTHER: "Other",
};

export const PAYMENT_MODES = Object.keys(PAYMENT_MODE_LABEL) as PaymentMode[];

/** Indian financial year (Apr-Mar) containing the date, as the API string "26-27". */
export function apiFyOf(date: Date): string {
	const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
	return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
}

/** "26-27" -> "2026-27". */
export function fyLabel(apiFy: string): string {
	return `20${apiFy}`;
}

/** The current FY, the previous three and the next one, newest first. */
export function fyOptions(today = new Date()): string[] {
	const current = apiFyOf(today);
	const start = Number(current.slice(0, 2));
	const options: string[] = [];
	for (let y = start + 1; y >= start - 3; y--) {
		options.push(`${String(y).padStart(2, "0")}-${String(y + 1).padStart(2, "0")}`);
	}
	return options;
}

export function isStale(err: unknown): boolean {
	return err instanceof PlatformApiError && err.status === 409;
}

export function errorMessage(err: unknown, fallback: string): string {
	return err instanceof PlatformApiError ? err.message : fallback;
}
