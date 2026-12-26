import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatSelectedDate, setSelectedDate, todayIso, useSelectedDate } from "./selectedDate";

describe("selectedDate", () => {
	it("starts on today and notifies readers when the top bar picks another day", () => {
		const { result } = renderHook(() => useSelectedDate());
		expect(result.current).toBe(todayIso());
		act(() => setSelectedDate("2026-12-25"));
		expect(result.current).toBe("2026-12-25");
		act(() => setSelectedDate(todayIso()));
	});

	it("ignores a blank or malformed date", () => {
		const { result } = renderHook(() => useSelectedDate());
		act(() => setSelectedDate(""));
		act(() => setSelectedDate("25/12/2026"));
		expect(result.current).toBe(todayIso());
	});

	it("formats a calendar day without shifting it across time zones", () => {
		expect(formatSelectedDate("2026-12-26")).toContain("26");
		expect(formatSelectedDate("2026-12-26")).toContain("Dec");
	});
});
