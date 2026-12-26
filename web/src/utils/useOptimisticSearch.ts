import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { ApiError } from "../api/client";

export const SEARCH_DEBOUNCE_MS = 250;

/** The server ignores surrounding and repeated spaces, so text differing only in those is the same search. */
export function normaliseQuery(text: string): string {
	return text.trim().replace(/\s+/g, " ");
}

interface SearchPageResult<T> {
	content: T[];
	totalElements: number;
}

interface OptimisticSearchOptions<T> {
	query: string;
	/** Everything else that decides the results (campus, filters...). Rows are never carried over from one scope to another. */
	scope: string;
	page?: number;
	pageSize: number;
	load: (query: string, page: number) => Promise<SearchPageResult<T>>;
	/** The server's matching rule applied to a loaded row; only used for the preview. */
	matches: (row: T, query: string) => boolean;
	errorMessage: string;
}

export interface OptimisticSearch<T> {
	/** The server's rows once it has answered, until then the rows already loaded that match. */
	rows: T[];
	/** Null until the server has answered this exact search. */
	total: number | null;
	/** True once `rows` is the server's answer. Only then does an empty list mean nothing matched. */
	settled: boolean;
	pending: boolean;
	error: string | null;
	retry: () => void;
}

interface Answer<T> {
	scope: string;
	query: string;
	page: number;
	rows: T[];
	total: number;
	/** Every row loaded in this scope so far, for previews. */
	known: T[];
}

/** Server search that reacts on the keystroke: rows already loaded are filtered in the browser at once, and the server's
 * answer replaces them. Typing is debounced; a filter or page change is asked for immediately. */
export function useOptimisticSearch<T extends { id: number }>({
	query: rawQuery,
	scope,
	page = 0,
	pageSize,
	load,
	matches,
	errorMessage,
}: OptimisticSearchOptions<T>): OptimisticSearch<T> {
	const query = normaliseQuery(rawQuery);
	const [answer, setAnswer] = useState<Answer<T> | null>(null);
	const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
	const [asked, setAsked] = useState<{ scope: string; query: string } | null>(null);
	const [attempt, setAttempt] = useState(0);
	const key = JSON.stringify([scope, query, page]);

	const run = useEffectEvent((isCurrent: () => boolean) => {
		setAsked({ scope, query });
		setFailure(null);
		load(query, page)
			.then(({ content, totalElements }) => {
				if (!isCurrent()) return;
				setAnswer((previous) => {
					const earlier = previous?.scope === scope ? previous.known : [];
					const fresh = new Set(content.map((row) => row.id));
					return { scope, query, page, rows: content, total: totalElements, known: [...content, ...earlier.filter((row) => !fresh.has(row.id))] };
				});
			})
			.catch((err) => {
				if (isCurrent()) setFailure({ key, message: err instanceof ApiError ? err.message : errorMessage });
			});
	});
	const isTyping = useEffectEvent(() => asked !== null && asked.scope === scope && asked.query !== query);

	useEffect(() => {
		// A slow answer to an earlier search must not overwrite the one asked for since.
		let current = true;
		const isCurrent = () => current;
		let timer: ReturnType<typeof setTimeout> | undefined;
		if (isTyping()) timer = setTimeout(() => run(isCurrent), SEARCH_DEBOUNCE_MS);
		else run(isCurrent);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [scope, query, page, attempt]);

	const sameScope = answer !== null && answer.scope === scope;
	const sameSearch = sameScope && answer.query === query;
	const settled = sameSearch && answer.page === page;
	const error = failure?.key === key ? failure.message : null;

	const rows = useMemo(() => {
		if (!answer || !sameScope) return [];
		// Turning a page keeps the current one on screen until the next arrives.
		if (sameSearch) return answer.rows;
		return answer.known.filter((row) => matches(row, query)).slice(0, pageSize);
	}, [answer, sameScope, sameSearch, matches, query, pageSize]);

	return {
		rows,
		total: sameSearch ? answer.total : null,
		settled,
		pending: !settled && error === null,
		error,
		retry: () => setAttempt((n) => n + 1),
	};
}
