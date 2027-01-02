import type { StaffLoanType } from "../../api/payrollLoans";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthLabel(year: number, month: number): string {
	return `${MONTHS[month - 1]} ${year}`;
}

export function money(amount: number): string {
	return amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function runStatusColor(status: string): "default" | "warning" | "success" | "info" {
	if (status === "FINALIZED") return "success";
	if (status === "DRAFT") return "warning";
	if (status === "SUBMITTED") return "info";
	return "default";
}

export const PAYMENT_MODE_LABELS = { BANK_TRANSFER: "Bank transfer", CASH: "Cash", CHEQUE: "Cheque" } as const;

/** yyyy-mm-dd of today in local time (the value an <input type="date"> uses). */
export function todayIso(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export const LOAN_TYPE_LABELS: Record<StaffLoanType, string> = { LOAN: "Loan", ADVANCE: "Salary advance" };
