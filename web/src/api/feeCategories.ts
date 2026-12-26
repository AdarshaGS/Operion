import { api } from "./client";

export interface CreateFeeCategoryRequest {
	code: string;
	name: string;
	description?: string | null;
	categoryType: string;
	/** Optional; the backend defaults it to false. */
	requiredAtAdmission?: boolean;
}

export interface FeeCategoryResponse {
	id: number;
	code: string;
	name: string;
	description: string | null;
	status: string;
	categoryType: string;
	requiredAtAdmission: boolean;
}

export function createFeeCategory(request: CreateFeeCategoryRequest): Promise<FeeCategoryResponse> {
	return api.post<FeeCategoryResponse>("/api/v1/fees/categories", request);
}

export function listFeeCategories(): Promise<FeeCategoryResponse[]> {
	return api.get<FeeCategoryResponse[]>("/api/v1/fees/categories");
}

export interface UpdateFeeCategoryRequest {
	name: string;
	description: string | null;
	requiredAtAdmission: boolean;
}

export function updateFeeCategory(id: number, request: UpdateFeeCategoryRequest): Promise<FeeCategoryResponse> {
	return api.put<FeeCategoryResponse>(`/api/v1/fees/categories/${id}`, request);
}

/** Refused by the backend (409) while any class has a fee in this category. */
export function deleteFeeCategory(id: number): Promise<void> {
	return api.delete<void>(`/api/v1/fees/categories/${id}`);
}
