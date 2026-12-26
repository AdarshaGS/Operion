import { api } from "../api/client";

export interface WalkthroughRequest {
	name: string;
	mobile: string;
	schoolName: string;
	studentCount: number | null;
	/** Optional pack codes chosen on the pricing card. */
	packs?: string[];
	/** Honeypot - always sent empty by the real form; bots that fill it are dropped server-side. */
	website: string;
}

/** Public, unauthenticated. 202 = accepted, 429 = rate limited. */
export function submitWalkthroughRequest(request: WalkthroughRequest): Promise<void> {
	return api.post<void>("/api/v1/public/walkthrough-requests", request);
}
