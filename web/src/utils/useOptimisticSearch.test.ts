import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { SEARCH_DEBOUNCE_MS, useOptimisticSearch } from "./useOptimisticSearch";

interface Row {
	id: number;
	name: string;
}
interface Call {
	query: string;
	page: number;
	answer: (rows: Row[], total?: number) => Promise<void>;
	fail: (error: Error) => Promise<void>;
}

const ASHA = { id: 1, name: "asha" };
const ANIL = { id: 2, name: "anil" };
const ARUN = { id: 3, name: "arun" };
const matches = (row: Row, query: string) => row.name.includes(query);

let calls: Call[];
const load = (query: string, page: number) =>
	new Promise<{ content: Row[]; totalElements: number }>((resolve, reject) => {
		calls.push({
			query,
			page,
			answer: (rows, total = rows.length) => act(async () => resolve({ content: rows, totalElements: total })),
			fail: (error) => act(async () => reject(error)),
		});
	});

function start() {
	const initialProps: { query: string; scope: string; page?: number } = { query: "", scope: "campus-1" };
	return renderHook((props: typeof initialProps) => useOptimisticSearch({ ...props, pageSize: 2, load, matches, errorMessage: "Failed" }), { initialProps });
}
const wait = (ms = SEARCH_DEBOUNCE_MS) => act(async () => void vi.advanceTimersByTime(ms));

beforeEach(() => {
	calls = [];
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe("useOptimisticSearch", () => {
	it("filters loaded rows on the keystroke, then takes the server's answer", async () => {
		const { result, rerender } = start();
		await calls[0].answer([ASHA, ANIL], 9);
		rerender({ query: "as", scope: "campus-1" });
		expect(result.current).toMatchObject({ rows: [ASHA], total: null, settled: false, pending: true });
		expect(calls).toHaveLength(1);
		await wait();
		await calls[1].answer([ASHA, ARUN]);
		expect(result.current).toMatchObject({ rows: [ASHA, ARUN], total: 2, settled: true, pending: false });
	});

	it("sends one request for a burst of typing", async () => {
		const { rerender } = start();
		await calls[0].answer([ASHA]);
		for (const query of ["a", "as", "ash"]) {
			rerender({ query, scope: "campus-1" });
			await wait(100);
		}
		await wait();
		expect(calls.map((call) => call.query)).toEqual(["", "ash"]);
	});

	it("does not call an empty preview a settled result", async () => {
		const { result, rerender } = start();
		await calls[0].answer([ASHA]);
		rerender({ query: "zoya", scope: "campus-1" });
		expect(result.current).toMatchObject({ rows: [], settled: false, pending: true });
		await wait();
		await calls[1].answer([]);
		expect(result.current).toMatchObject({ rows: [], settled: true });
	});

	it("ignores a late answer to an earlier search", async () => {
		const { result, rerender } = start();
		await calls[0].answer([]);
		rerender({ query: "an", scope: "campus-1" });
		await wait();
		rerender({ query: "as", scope: "campus-1" });
		await wait();
		await calls[2].answer([ASHA]);
		await calls[1].answer([ANIL]);
		expect(result.current.rows).toEqual([ASHA]);
	});

	it("never previews rows from another scope, and asks for the new one at once", async () => {
		const { result, rerender } = start();
		await calls[0].answer([ASHA]);
		rerender({ query: "", scope: "campus-2" });
		expect(result.current).toMatchObject({ rows: [], settled: false });
		expect(calls).toHaveLength(2);
		await calls[1].answer([ANIL]);
		rerender({ query: "a", scope: "campus-2" });
		expect(result.current.rows).toEqual([ANIL]);
	});

	it("keeps the page on screen, with its total, while the next one loads", async () => {
		const { result, rerender } = start();
		await calls[0].answer([ASHA, ANIL], 3);
		rerender({ query: "", scope: "campus-1", page: 1 });
		expect(calls[1].page).toBe(1);
		expect(result.current).toMatchObject({ rows: [ASHA, ANIL], total: 3, settled: false });
		await calls[1].answer([ARUN], 3);
		expect(result.current.rows).toEqual([ARUN]);
	});

	it("keeps the preview when the search fails, and can retry", async () => {
		const { result, rerender } = start();
		await calls[0].answer([ASHA, ANIL]);
		rerender({ query: "as", scope: "campus-1" });
		await wait();
		await calls[1].fail(new ApiError(500, "Server down"));
		expect(result.current).toMatchObject({ rows: [ASHA], error: "Server down", settled: false, pending: false });
		await act(async () => result.current.retry());
		expect(result.current).toMatchObject({ error: null, pending: true });
		await calls[2].answer([ASHA]);
		expect(result.current).toMatchObject({ settled: true, error: null });
	});
});
