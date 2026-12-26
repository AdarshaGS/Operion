import type { NavigateOptions } from "react-router-dom";

export interface FeeTarget {
	studentEnrollmentId: number;
	academicYearId: number;
	schoolClassId: number;
}

/** What the collect page shows and does beyond its URL. Kept in router state so names never end up in a URL. */
export interface CollectFeeState {
	studentLabel?: string;
	backTo?: string;
}

export function targetParams(target: FeeTarget): Record<string, string> {
	return {
		enrollment: String(target.studentEnrollmentId),
		year: String(target.academicYearId),
		class: String(target.schoolClassId),
	};
}

/** `navigate(...)` arguments for one student's collect page; `assign` opens the Assign fee form on arrival. */
export function collectFeeLink(target: FeeTarget, state: CollectFeeState, assign = false): [string, NavigateOptions] {
	const params = new URLSearchParams({ ...targetParams(target), ...(assign ? { assign: "1" } : {}) });
	return [`/fees/collect?${params}`, { state }];
}

/** `navigate(...)` arguments for the Record payment page; it carries the collect page's state so the way back stays intact. */
export function recordPaymentLink(target: FeeTarget, state: CollectFeeState | null): [string, NavigateOptions] {
	return [`/fees/pay?${new URLSearchParams(targetParams(target))}`, { state }];
}

/** The student named by the URL, or null when it names none (or is malformed). */
export function targetFromParams(params: URLSearchParams): FeeTarget | null {
	const [studentEnrollmentId, academicYearId, schoolClassId] = ["enrollment", "year", "class"].map((key) => Number(params.get(key)));
	return [studentEnrollmentId, academicYearId, schoolClassId].every((id) => Number.isInteger(id) && id > 0)
		? { studentEnrollmentId, academicYearId, schoolClassId }
		: null;
}

/** One page of bulk collection; each student is a request of its own, so the number is kept sensible. */
export const MAX_BULK_STUDENTS = 50;

const BULK_PATH = { collect: "/fees/collect-bulk", refund: "/fees/refund-bulk", cancel: "/fees/cancel-bulk" };
export type BulkFeeAction = keyof typeof BULK_PATH;

/** `navigate(...)` arguments for a bulk page covering several students of one academic year. */
export function bulkFeeLink(action: BulkFeeAction, academicYearId: number, studentEnrollmentIds: number[], state: CollectFeeState): [string, NavigateOptions] {
	return [`${BULK_PATH[action]}?year=${academicYearId}&students=${studentEnrollmentIds.join(",")}`, { state }];
}

export function bulkTargetFromParams(params: URLSearchParams): { academicYearId: number; studentEnrollmentIds: number[] } | null {
	const valid = (id: number) => Number.isInteger(id) && id > 0;
	const academicYearId = Number(params.get("year"));
	const ids = [...new Set((params.get("students") ?? "").split(",").map(Number))];
	return valid(academicYearId) && ids.length <= MAX_BULK_STUDENTS && ids.every(valid) ? { academicYearId, studentEnrollmentIds: ids } : null;
}
