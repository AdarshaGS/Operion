import type { FinanceSummaryResponse } from "../api/finance";
import { quote, type PublicPriceList } from "../../pricing/priceQuote";

export interface CostBudgets {
	/** Sum of SHARED_FIXED budgets (whole company, per year). */
	sharedFixed: number;
	/** Sum of PER_SCHOOL budgets, planned for k0 schools. */
	perSchool: number;
	/** Sum of PER_STUDENT budgets, planned for k0 x s students. */
	perStudent: number;
}

export interface CostCheckInput extends CostBudgets {
	/** Expected schools the budget was planned for (1 or more). */
	k0: number;
	/** Students per school (1 or more). */
	students: number;
	/** Margin wanted, in percent (0 to 95). */
	marginPercent: number;
}

export interface CostCheckRow {
	schools: number;
	costPerStudent: number;
	targetPerStudent: number;
	allPacksPrice: number;
	/** Margin at the all-packs price, in percent. */
	marginAtPrice: number;
	yearlyRevenuePerSchool: number;
	/** True when the all-packs price is below the target. */
	belowTarget: boolean;
	isExpected: boolean;
}

export const BASE_SCHOOL_COUNTS = [1, 2, 3, 5];

export function budgetsFromSummary(summary: FinanceSummaryResponse): CostBudgets {
	const sum = (type: string) => summary.categories.filter((c) => c.costType === type).reduce((s, c) => s + c.budget, 0);
	return { sharedFixed: sum("SHARED_FIXED"), perSchool: sum("PER_SCHOOL"), perStudent: sum("PER_STUDENT") };
}

export function validateCostInput(input: Pick<CostCheckInput, "k0" | "students" | "marginPercent">): string | null {
	if (!Number.isInteger(input.k0) || input.k0 < 1) return "Expected schools must be 1 or more.";
	if (!Number.isInteger(input.students) || input.students < 1) return "Students per school must be 1 or more.";
	if (Number.isNaN(input.marginPercent) || input.marginPercent < 0 || input.marginPercent > 95) return "Margin must be from 0 to 95%.";
	return null;
}

/** Cost per student with k schools: c(k) = (F/k + P)/s + V, where P and V are the budgets scaled back
 * to one school / one student (they were planned for k0 schools). */
export function costPerStudent(input: CostCheckInput, k: number): number {
	const f = input.sharedFixed;
	const p = input.perSchool / input.k0;
	const v = input.perStudent / (input.k0 * input.students);
	return (f / k + p) / input.students + v;
}

export function costCheck(input: CostCheckInput, list: PublicPriceList): CostCheckRow[] {
	const error = validateCostInput(input);
	if (error) throw new RangeError(error);
	const allCodes = list.packs.map((p) => p.code);
	const q = quote(list, allCodes, input.students);
	// max(sum of agreed rates, minimum / students) == yearly value / students
	const price = q.yearlyValue / input.students;
	const counts = [...new Set([...BASE_SCHOOL_COUNTS, input.k0])].sort((a, b) => a - b);
	return counts.map((k) => {
		const c = costPerStudent(input, k);
		const target = c / (1 - input.marginPercent / 100);
		return {
			schools: k,
			costPerStudent: c,
			targetPerStudent: target,
			allPacksPrice: price,
			marginAtPrice: price > 0 ? ((price - c) / price) * 100 : -Infinity,
			yearlyRevenuePerSchool: q.yearlyValue,
			belowTarget: price < target,
			isExpected: k === input.k0,
		};
	});
}
