/** Raise arithmetic shared by the appraisal raise dialog, the one-person raise card and the general bulk raise page.
 * Money is worked in whole paise (BigInt where a product could pass 2^53), so 0.1 + 0.2 style errors never reach a salary. */

export const MAX_RAISE_ROWS = 500;
export const MAX_REASON_LENGTH = 500;
const MAX_BASIC_PAISE = 99999999999999n;

const MONEY_TEXT = /^\d+(\.\d+)?$/;

/** Whole paise of a typed amount, or null when it is not a plain non-negative number. Extra decimals are rounded half up. */
function toPaise(text: string): bigint | null {
	const t = text.trim();
	if (!MONEY_TEXT.test(t)) return null;
	const [whole, frac = ""] = t.split(".");
	const paise = BigInt(whole) * 100n + BigInt(frac.slice(0, 2).padEnd(2, "0"));
	return frac.length > 2 && frac.charCodeAt(2) >= 53 ? paise + 1n : paise;
}

function fromPaise(paise: bigint): number {
	return Number(paise) / 100;
}

/** Current basic in paise. Salaries come from the server with at most 2 decimals. */
function currentPaise(current: number): bigint {
	return BigInt(Math.round(current * 100));
}

/** Percent typed as text into hundredths of a percent (basis points); null when not a plain non-negative number. */
function toBasisPoints(text: string): bigint | null {
	const p = toPaise(text);
	return p;
}

/** New basic = current * (1 + pct/100), rounded half up to 2 decimals. Null when the percentage is not a number. */
export function basicFromPercent(current: number, pctText: string): number | null {
	const bp = toBasisPoints(pctText);
	if (bp === null) return null;
	const product = currentPaise(current) * (10000n + bp);
	return fromPaise((product + 5000n) / 10000n);
}

/** New basic = current + a fixed amount. Null when the amount is not a number. */
export function basicFromAmount(current: number, amountText: string): number | null {
	const add = toPaise(amountText);
	return add === null ? null : fromPaise(currentPaise(current) + add);
}

export type IncreaseMode = "percent" | "amount";

/** The new basic text a common "Increase by" gives a row; "" when the common value is empty or not a number. */
export function applyIncrease(current: number, mode: IncreaseMode, valueText: string): string {
	if (valueText.trim() === "") return "";
	const result = mode === "percent" ? basicFromPercent(current, valueText) : basicFromAmount(current, valueText);
	return result === null ? "" : String(result);
}

/** How much of the current basic the new basic adds, as a percentage rounded to 2 decimals; null when not computable. */
export function percentIncrease(current: number, newBasic: number): number | null {
	if (!(current > 0) || !Number.isFinite(newBasic)) return null;
	const cur = currentPaise(current);
	const diff = BigInt(Math.round(newBasic * 100)) - cur;
	const scaled = diff * 10000n;
	const q = (scaled < 0n ? scaled - cur / 2n : scaled + cur / 2n) / cur;
	return Number(q) / 100;
}

export interface RowCheck {
	/** Typed new basic. */
	newText: string;
	currentBasic: number;
	/** The date picked for the whole raise; "" while empty. */
	effectiveFrom: string;
	/** The date of the person's current structure. */
	currentEffectiveFrom: string | null;
}

/** The first thing wrong with a row's new basic or date, in plain words; null when it can be sent. */
export function rowProblem({ newText, currentBasic, effectiveFrom, currentEffectiveFrom }: RowCheck): string | null {
	const t = newText.trim();
	if (t === "") return "Enter the new basic";
	if (!MONEY_TEXT.test(t)) return "Enter a number";
	const frac = t.split(".")[1];
	if (frac !== undefined && frac.length > 2) return "At most 2 decimals";
	const paise = toPaise(t) as bigint;
	if (paise <= currentPaise(currentBasic)) return "Must be higher than the current basic";
	if (paise > MAX_BASIC_PAISE) return "Too large";
	if (effectiveFrom !== "" && currentEffectiveFrom && effectiveFrom <= currentEffectiveFrom) {
		return `Date must be after ${currentEffectiveFrom}, when the current salary started`;
	}
	return null;
}

/** The typed value as a number, rounded to 2 decimals; NaN when it is not a number. */
export function parseBasic(text: string): number {
	const p = toPaise(text);
	return p === null ? NaN : fromPaise(p);
}

/** Sum of (new - current) over the given pairs, exact to the paisa. */
export function totalIncrease(pairs: { currentBasic: number; newBasic: number }[]): number {
	let sum = 0n;
	for (const { currentBasic, newBasic } of pairs) {
		sum += BigInt(Math.round(newBasic * 100)) - currentPaise(currentBasic);
	}
	return fromPaise(sum);
}

/** True when arrears can exist: the date falls in an earlier month than this one. */
export function arrearsPossible(effectiveFrom: string, todayIso: string): boolean {
	return effectiveFrom.length >= 7 && effectiveFrom.slice(0, 7) < todayIso.slice(0, 7);
}

/** A reason typed by the Owner for someone not eligible: trimmed, 1 to 500 characters. */
export function reasonProblem(reason: string): string | null {
	const t = reason.trim();
	if (t === "") return "A reason is required";
	if (t.length > MAX_REASON_LENGTH) return `At most ${MAX_REASON_LENGTH} characters`;
	return null;
}

/** What the success tick and the raise card say once raises are saved. */
export const RAISE_DONE = "Salary raise done";
