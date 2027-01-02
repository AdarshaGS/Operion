import { platformApi } from "./platformClient";
import type { DiscountSlab, PriceListModule, Quote } from "../../pricing/priceQuote";

const BASE = "/api/v1/platform/price-lists";

export type { DiscountSlab, PriceListModule, Quote };

export interface PriceListPackResponse {
	code: string;
	name: string;
	description: string | null;
	core: boolean;
	pricePerStudentPerYear: number;
	sortOrder: number;
	modules: PriceListModule[];
}

export interface PriceListResponse {
	listVersion: number;
	publishedAt: string;
	publishedByEmail: string | null;
	changeNote: string | null;
	minimumAnnualAmount: number;
	setupFee: number;
	termsPerYear: number;
	quoteTerms: string;
	packs: PriceListPackResponse[];
	discountSlabs: DiscountSlab[];
	/** Every module, including any added since this list was published. */
	availableModules: { code: string; label: string }[];
}

export interface PublishPackRequest {
	code: string;
	name: string;
	description: string | null;
	core: boolean;
	pricePerStudentPerYear: number;
	sortOrder: number;
	modules: string[];
}

export interface PublishPriceListRequest {
	basedOnVersion: number;
	minimumAnnualAmount: number;
	setupFee: number;
	termsPerYear: number;
	quoteTerms: string;
	changeNote: string | null;
	packs: PublishPackRequest[];
	discountSlabs: DiscountSlab[];
}

export interface PreviewQuoteRequest {
	listVersion?: number;
	packCodes: string[];
	students: number;
	discountPercent?: number;
}

export function getCurrentPriceList(): Promise<PriceListResponse> {
	return platformApi.get(`${BASE}/current`);
}
export function listPriceLists(): Promise<PriceListResponse[]> {
	return platformApi.get(BASE);
}
export function getPriceList(listVersion: number): Promise<PriceListResponse> {
	return platformApi.get(`${BASE}/${listVersion}`);
}
export function publishPriceList(body: PublishPriceListRequest): Promise<PriceListResponse> {
	return platformApi.post(BASE, body);
}
export function previewQuote(body: PreviewQuoteRequest): Promise<Quote> {
	return platformApi.post(`${BASE}/quote`, body);
}
