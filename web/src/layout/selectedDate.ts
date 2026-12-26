import { useSyncExternalStore } from "react";

/** The working date picked in the top bar (YYYY-MM-DD, local calendar) - the same tiny shared store as
 * selectedCampus.ts / selectedAcademicYear.ts. Unlike those it is NOT persisted: every fresh load starts on
 * today, so nobody opens the app and unknowingly works on a stale day. Day-based screens (attendance) read it. */

/** Local calendar date (not UTC), so the day is right late in the evening / early in the morning. */
export function todayIso(): string {
	const now = new Date();
	return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

let selectedDate: string = todayIso();
const listeners = new Set<() => void>();

export function setSelectedDate(date: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date === selectedDate) return;
	selectedDate = date;
	listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function useSelectedDate(): string {
	return useSyncExternalStore(subscribe, () => selectedDate);
}

/** "Sat, 26 Dec, 2026" for a YYYY-MM-DD date, read as a local calendar day. */
export function formatSelectedDate(date: string): string {
	return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(
		new Date(`${date}T00:00:00`),
	);
}
