import type { FeeAppliesTo, InstallmentEntry } from "../../api/feeStructures";

/** Same rupee format the fees pages use (en-IN grouping), with paise kept when present. */
export function currency(amount: number): string {
	return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export const APPLIES_TO_HELP: Record<FeeAppliesTo, string> = {
	EVERYONE: "All classes this year, and students who join later",
	CLASS: "The classes you pick, and students who join them later",
	STUDENT: "Only the students you pick",
};

/** Splits `amount` equally in paise, the remainder going on the last instalment (100 over 3 = 33.33, 33.33, 33.34). */
export function splitInstallments(amount: number, dueDates: string[]): InstallmentEntry[] {
	const totalPaise = Math.round(amount * 100);
	const count = dueDates.length;
	if (count === 0) return [];
	const base = Math.floor(totalPaise / count);
	return dueDates.map((dueDate, index) => ({
		installmentNumber: index + 1,
		dueDate,
		amount: (index === count - 1 ? totalPaise - base * (count - 1) : base) / 100,
	}));
}
