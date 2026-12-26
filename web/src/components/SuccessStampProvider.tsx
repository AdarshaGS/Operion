import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { SuccessStamp } from "./SuccessStamp";

interface SuccessStampApi {
	/** Show the green success tick with this text for 3 seconds. A new call replaces any tick still showing. */
	show: (title: string) => void;
}

const SuccessStampContext = createContext<SuccessStampApi | null>(null);

/**
 * Mounted once at the app root so the tick survives navigation and closing dialogs:
 * a page can call `show(...)` and then navigate away immediately.
 */
export function SuccessStampProvider({ children }: { children: ReactNode }) {
	// `key` restarts the animation when a second success arrives while one is showing.
	const [current, setCurrent] = useState<{ key: number; title: string } | null>(null);
	const show = useCallback((title: string) => setCurrent((prev) => ({ key: (prev?.key ?? 0) + 1, title })), []);
	const clear = useCallback(() => setCurrent(null), []);
	const api = useMemo(() => ({ show }), [show]);

	return (
		<SuccessStampContext.Provider value={api}>
			{children}
			{current && <SuccessStamp key={current.key} title={current.title} onDone={clear} />}
		</SuccessStampContext.Provider>
	);
}

/** Returns `show(title)`. Outside the provider (e.g. an isolated component test) it is a no-op. */
// eslint-disable-next-line react-refresh/only-export-components
export function useSuccessStamp(): SuccessStampApi {
	return useContext(SuccessStampContext) ?? NOOP;
}

const NOOP: SuccessStampApi = { show: () => {} };
