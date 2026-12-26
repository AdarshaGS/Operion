/** Pure price-quote maths shared by the platform Pricing page and the public marketing card.
 * Mirrors the backend PriceCalculator: integer paise arithmetic, HALF_UP, discount applied to the
 * per-student pack rate. No React and no platform imports here. */

export interface PriceListModule {
	code: string;
	label: string;
}

export interface PriceListPack {
	code: string;
	name: string;
	description: string | null;
	core: boolean;
	pricePerStudentPerYear: number;
	sortOrder: number;
	modules: PriceListModule[];
}

export interface DiscountSlab {
	minStudents: number;
	discountPercent: number;
}

export interface PublicPriceList {
	listVersion?: number;
	minimumAnnualAmount: number;
	setupFee: number;
	termsPerYear: number;
	quoteTerms: string;
	packs: PriceListPack[];
	discountSlabs: DiscountSlab[];
}

export interface PackLine {
	code: string;
	name: string;
	core: boolean;
	listPrice: number;
	agreedPrice: number;
	annualAmount: number;
}

export interface Quote {
	packs: PackLine[];
	discountPercent: number;
	ratePerStudent: number;
	packsAnnual: number;
	minimumAnnual: number;
	minimumTopUp: number;
	yearlyValue: number;
	setupFee: number;
}

export const MIN_STUDENTS = 1;
export const MAX_STUDENTS = 100000;
export const MAX_DISCOUNT = 90;

const toPaise = (rupees: number) => Math.round(rupees * 100);
const fromPaise = (paise: number) => paise / 100;

/** HALF_UP division of a non-negative integer. */
function divHalfUp(numerator: number, denominator: number): number {
	return Math.floor((numerator * 2 + denominator) / (denominator * 2));
}

/** The discount that applies: the override if given, else the slab with the largest minStudents that is
 * at or below the student count, else 0. */
export function slabDiscount(list: Pick<PublicPriceList, "discountSlabs">, students: number): number {
	let best: DiscountSlab | undefined;
	for (const slab of list.discountSlabs) {
		if (slab.minStudents <= students && (!best || slab.minStudents > best.minStudents)) best = slab;
	}
	return best?.discountPercent ?? 0;
}

export function quote(list: PublicPriceList, packCodes: string[], students: number, discountOverride?: number): Quote {
	if (!Number.isInteger(students) || students < MIN_STUDENTS || students > MAX_STUDENTS) {
		throw new RangeError(`Students must be a whole number from ${MIN_STUDENTS} to ${MAX_STUDENTS}.`);
	}
	if (discountOverride !== undefined && (Number.isNaN(discountOverride) || discountOverride < 0 || discountOverride > MAX_DISCOUNT)) {
		throw new RangeError(`Discount must be from 0 to ${MAX_DISCOUNT}%.`);
	}
	const known = new Set(list.packs.map((p) => p.code));
	for (const code of packCodes) {
		if (!known.has(code)) throw new RangeError(`Unknown pack ${code}.`);
	}
	const chosen = new Set(packCodes);
	const discount = discountOverride ?? slabDiscount(list, students);
	const discountBp = Math.round(discount * 100);

	const lines = [...list.packs]
		.sort((a, b) => a.sortOrder - b.sortOrder)
		.filter((p) => p.core || chosen.has(p.code))
		.map((p): PackLine & { agreedPaise: number; annualPaise: number } => {
			const listPaise = toPaise(p.pricePerStudentPerYear);
			const agreedPaise = divHalfUp(listPaise * (10000 - discountBp), 10000);
			const annualPaise = students * agreedPaise;
			return {
				code: p.code,
				name: p.name,
				core: p.core,
				listPrice: fromPaise(listPaise),
				agreedPrice: fromPaise(agreedPaise),
				annualAmount: fromPaise(annualPaise),
				agreedPaise,
				annualPaise,
			};
		});

	const ratePaise = lines.reduce((sum, l) => sum + l.agreedPaise, 0);
	const packsPaise = lines.reduce((sum, l) => sum + l.annualPaise, 0);
	const minimumPaise = toPaise(list.minimumAnnualAmount);
	const yearlyPaise = Math.max(packsPaise, minimumPaise);

	return {
		packs: lines.map(({ agreedPaise: _a, annualPaise: _b, ...line }) => line),
		discountPercent: discount,
		ratePerStudent: fromPaise(ratePaise),
		packsAnnual: fromPaise(packsPaise),
		minimumAnnual: fromPaise(minimumPaise),
		minimumTopUp: fromPaise(yearlyPaise - packsPaise),
		yearlyValue: fromPaise(yearlyPaise),
		setupFee: fromPaise(toPaise(list.setupFee)),
	};
}
