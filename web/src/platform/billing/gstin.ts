/** Mirror of the backend GstinValidator / IndianState - keep in step with src/main/java/com/operion/billing. */

export const INDIAN_STATES: { code: string; name: string }[] = [
	{ code: "01", name: "Jammu and Kashmir" },
	{ code: "02", name: "Himachal Pradesh" },
	{ code: "03", name: "Punjab" },
	{ code: "04", name: "Chandigarh" },
	{ code: "05", name: "Uttarakhand" },
	{ code: "06", name: "Haryana" },
	{ code: "07", name: "Delhi" },
	{ code: "08", name: "Rajasthan" },
	{ code: "09", name: "Uttar Pradesh" },
	{ code: "10", name: "Bihar" },
	{ code: "11", name: "Sikkim" },
	{ code: "12", name: "Arunachal Pradesh" },
	{ code: "13", name: "Nagaland" },
	{ code: "14", name: "Manipur" },
	{ code: "15", name: "Mizoram" },
	{ code: "16", name: "Tripura" },
	{ code: "17", name: "Meghalaya" },
	{ code: "18", name: "Assam" },
	{ code: "19", name: "West Bengal" },
	{ code: "20", name: "Jharkhand" },
	{ code: "21", name: "Odisha" },
	{ code: "22", name: "Chhattisgarh" },
	{ code: "23", name: "Madhya Pradesh" },
	{ code: "24", name: "Gujarat" },
	{ code: "25", name: "Daman and Diu (old code)" },
	{ code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
	{ code: "27", name: "Maharashtra" },
	{ code: "28", name: "Andhra Pradesh (before division)" },
	{ code: "29", name: "Karnataka" },
	{ code: "30", name: "Goa" },
	{ code: "31", name: "Lakshadweep" },
	{ code: "32", name: "Kerala" },
	{ code: "33", name: "Tamil Nadu" },
	{ code: "34", name: "Puducherry" },
	{ code: "35", name: "Andaman and Nicobar Islands" },
	{ code: "36", name: "Telangana" },
	{ code: "37", name: "Andhra Pradesh" },
	{ code: "38", name: "Ladakh" },
	{ code: "97", name: "Other Territory" },
];

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PINCODE_PATTERN = /^[0-9]{6}$/;

export function normaliseGstin(value: string | null | undefined): string {
	return (value ?? "").trim().toUpperCase();
}

export function isStateCode(code: string): boolean {
	return INDIAN_STATES.some((s) => s.code === code);
}

function checksumOk(gstin: string): boolean {
	let sum = 0;
	for (let i = 0; i < 14; i++) {
		const v = CHARSET.indexOf(gstin[i]);
		const p = v * (i % 2 === 0 ? 1 : 2);
		sum += Math.floor(p / 36) + (p % 36);
	}
	return (36 - (sum % 36)) % 36 === CHARSET.indexOf(gstin[14]);
}

/** Returns an error message, or null when valid. Blank input is valid (callers decide if it is required). */
export function validateGstin(value: string, stateCode?: string | null, pan?: string | null): string | null {
	const gstin = normaliseGstin(value);
	if (!gstin) return null;
	if (!GSTIN_PATTERN.test(gstin)) return "GSTIN must be 15 characters in the standard GSTIN format";
	if (!isStateCode(gstin.substring(0, 2))) return `GSTIN starts with an unknown state code ${gstin.substring(0, 2)}`;
	if (!checksumOk(gstin)) return "GSTIN checksum is wrong - please re-check the number";
	if (stateCode && gstin.substring(0, 2) !== stateCode) {
		return `GSTIN state code ${gstin.substring(0, 2)} does not match the selected state ${stateCode}`;
	}
	if (pan && gstin.substring(2, 12) !== pan.trim().toUpperCase()) return `GSTIN does not contain the PAN ${pan.trim().toUpperCase()}`;
	return null;
}

export function stateFromGstin(value: string): string | null {
	const code = normaliseGstin(value).substring(0, 2);
	return isStateCode(code) ? code : null;
}

export function validatePan(value: string): string | null {
	const pan = value.trim().toUpperCase();
	if (!pan) return null;
	return PAN_PATTERN.test(pan) ? null : "PAN must look like ABCDE1234F";
}

export function validateIfsc(value: string): string | null {
	const ifsc = value.trim().toUpperCase();
	if (!ifsc) return null;
	return IFSC_PATTERN.test(ifsc) ? null : "IFSC must look like HDFC0001234";
}

export function validatePincode(value: string): string | null {
	const pin = value.trim();
	if (!pin) return null;
	return PINCODE_PATTERN.test(pin) ? null : "Pincode must be 6 digits";
}

const NUMBER_TOKENS = /\{FY\}|\{SEQ(?::(\d+))?\}/g;
const MAX_NUMBER_LENGTH = 16;
const FY_LENGTH = 5;

/** Renders a sample number like OP/26-27/0001, or an error message when the template breaks the GST 16-character rule. */
export function previewNumberFormat(template: string, seq = 1, fy = "26-27"): { sample?: string; error?: string } {
	const value = template.trim();
	if (!value) return {};
	const tokens = [...value.matchAll(NUMBER_TOKENS)];
	const fyCount = tokens.filter((t) => t[0] === "{FY}").length;
	if (fyCount !== 1 || tokens.length - fyCount !== 1) return { error: "Must contain {FY} and {SEQ:n} exactly once, e.g. OP/{FY}/{SEQ:4}" };
	const sample = value.replace("{FY}", fy).replace(/\{SEQ(?::(\d+))?\}/, (_m, n) => String(seq).padStart(n ? Number(n) : 1, "0"));
	if (/[^A-Z0-9/-]/.test(value.replace(NUMBER_TOKENS, ""))) return { error: "Only capital letters, digits, '/' and '-' are allowed besides {FY} and {SEQ:n}" };
	if (sample.length > MAX_NUMBER_LENGTH || sample.length - fy.length + FY_LENGTH > MAX_NUMBER_LENGTH) {
		return { error: `Numbers must be at most ${MAX_NUMBER_LENGTH} characters (GST rule) - this renders ${sample.length}` };
	}
	return { sample };
}
