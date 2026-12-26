import { ApiError, api } from "../api/client";
import type { PublicPriceList } from "../pricing/priceQuote";

export interface MarketingPriceList extends PublicPriceList {
	currency: string;
	gstRatePercent: number;
}

/** Public, unauthenticated. Resolves null when nothing is published (404); other failures throw. */
export async function getPublicPriceList(): Promise<MarketingPriceList | null> {
	try {
		return await api.get<MarketingPriceList>("/api/v1/public/price-list");
	} catch (err) {
		if (err instanceof ApiError && err.status === 404) return null;
		throw err;
	}
}
