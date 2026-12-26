import { api } from "./client";

/** Every number here is an unverified default; the organisation's CA must confirm it before TDS is enabled. */
export interface TdsSettings {
	/** yyyy-mm-dd; null when nothing has been saved yet (the numbers are then the built-in defaults, TDS off). */
	effectiveFrom: string | null;
	financialYearStart: string | null;
	tdsEnabled: boolean;
	newRegimeStandardDeduction: number;
	oldRegimeStandardDeduction: number;
	rebate87aNewLimit: number;
	rebate87aNewMax: number;
	rebate87aOldLimit: number;
	rebate87aOldMax: number;
	cessRate: number;
	noPanRate: number;
	versions: string[];
}

export type SaveTdsSettingsRequest = Omit<TdsSettings, "effectiveFrom" | "financialYearStart" | "versions"> & { effectiveFrom: string };

export type TdsRegime = "NEW" | "OLD";

export interface TdsSlab {
	minIncome: number;
	/** Inclusive upper limit; null means no limit. */
	maxIncome: number | null;
	/** Percentage. */
	rate: number;
}

export interface TdsSlabs {
	financialYearStart: string;
	regime: TdsRegime;
	/** False when the organisation has none yet and the built-in (unverified) defaults are shown. */
	saved: boolean;
	slabsFromYear: string | null;
	slabs: TdsSlab[];
}

export interface TdsBand {
	minIncome: number;
	maxIncome: number | null;
	rate: number;
	incomeInBand: number;
	tax: number;
}

/** "How was this calculated?" - the TDS working of one payslip. */
export interface TdsWorking {
	regime: TdsRegime;
	ytdTaxable: number;
	currentGross: number;
	futureGross: number;
	monthsAfterCurrent: number;
	projectedIncome: number;
	standardDeduction: number;
	declaredDeductions: number;
	taxableIncome: number;
	bands: TdsBand[];
	slabTax: number;
	rebate: number;
	cess: number;
	taxAfterCess: number;
	noPanRuleApplied: boolean;
	annualTax: number;
	ytdTds: number;
	monthsRemainingIncludingCurrent: number;
	monthlyTds: number;
	/** What the payslip actually deducted. */
	deducted: number;
	warning: string | null;
}

export function getTdsSettings(): Promise<TdsSettings> {
	return api.get<TdsSettings>("/api/v1/payroll/tds-settings");
}

export function saveTdsSettings(request: SaveTdsSettingsRequest): Promise<TdsSettings> {
	return api.put<TdsSettings>("/api/v1/payroll/tds-settings", request);
}

export function getTdsSlabs(regime: TdsRegime, financialYear?: number): Promise<TdsSlabs> {
	const year = financialYear === undefined ? "" : `&financialYear=${financialYear}`;
	return api.get<TdsSlabs>(`/api/v1/payroll/tds-slabs?regime=${regime}${year}`);
}

export function saveTdsSlabs(financialYear: number, regime: TdsRegime, slabs: TdsSlab[]): Promise<TdsSlabs> {
	return api.put<TdsSlabs>("/api/v1/payroll/tds-slabs", { financialYear, regime, slabs });
}

/** path is /api/v1/payroll/payslips/{id}/tds-working or /api/v1/me/payslips/{id}/tds-working. */
export function getTdsWorking(path: string): Promise<TdsWorking> {
	return api.get<TdsWorking>(path);
}
