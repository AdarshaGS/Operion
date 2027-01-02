import { useMemo, useSyncExternalStore } from "react";

/** The academic year picked in the top bar - the same tiny shared store as selectedCampus.ts, so any screen
 * can read it without provider wiring. The top-bar picker is the only writer; the choice persists per-browser.
 *
 * `null` means "not known yet" (before the picker has loaded the years) - callers then show everything. */
export const ACADEMIC_YEAR_KEY = "operion.selectedAcademicYearId";

export function readStoredAcademicYear(): number | null {
	try {
		const raw = localStorage.getItem(ACADEMIC_YEAR_KEY);
		const id = raw ? Number(raw) : NaN;
		return Number.isFinite(id) && id > 0 ? id : null;
	} catch {
		return null;
	}
}

export function writeStoredAcademicYear(id: number) {
	try {
		localStorage.setItem(ACADEMIC_YEAR_KEY, String(id));
	} catch {
		// per-viewer convenience only - fine to no-op when storage is unavailable
	}
}

/** The years offered in the top bar: only ACTIVE ones. Draft and closed years stay on the Academic years settings page. */
export function activeAcademicYears<T extends { status: string }>(years: T[]): T[] {
	return years.filter((y) => y.status === "ACTIVE");
}

/** Picks the year to start on: a stored year that still exists, else the current year, else the first. */
export function resolveAcademicYearSelection(stored: number | null, years: { id: number; current: boolean }[]): number | null {
	if (stored !== null && years.some((y) => y.id === stored)) return stored;
	return years.find((y) => y.current)?.id ?? years[0]?.id ?? null;
}

// Starts from the stored year so the first screens already filter; the picker re-resolves it against the
// real year list once that loads (and corrects a stale id).
let selectedAcademicYearId: number | null = readStoredAcademicYear();
const listeners = new Set<() => void>();

export function setSelectedAcademicYearId(id: number | null) {
	if (id === selectedAcademicYearId) return;
	selectedAcademicYearId = id;
	listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useSelectedAcademicYearId(): number | null {
	return useSyncExternalStore(subscribe, () => selectedAcademicYearId);
}

const changeListeners = new Set<() => void>();

/** Tells the top-bar picker that a year was added, closed or made current, so it reloads its list. */
export function notifyAcademicYearsChanged() {
	changeListeners.forEach((listener) => listener());
}

export function onAcademicYearsChanged(listener: () => void) {
	changeListeners.add(listener);
	return () => {
		changeListeners.delete(listener);
	};
}

/** Keeps only items of the picked year; null (not known yet) keeps everything. */
export function filterByAcademicYear<T extends { academicYearId: number }>(items: T[], academicYearId: number | null): T[] {
	return academicYearId === null ? items : items.filter((item) => item.academicYearId === academicYearId);
}

/** `items` limited to the academic year picked in the top bar. */
export function useAcademicYearFiltered<T extends { academicYearId: number }>(items: T[]): T[] {
	const academicYearId = useSelectedAcademicYearId();
	return useMemo(() => filterByAcademicYear(items, academicYearId), [items, academicYearId]);
}
