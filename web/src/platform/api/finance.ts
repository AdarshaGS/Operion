import { platformApi } from "./platformClient";

const BASE = "/api/v1/platform/finance";

export type CostType = "SHARED_FIXED" | "PER_SCHOOL" | "PER_STUDENT";
export type PaymentMode = "BANK_TRANSFER" | "UPI" | "CARD" | "CASH" | "CHEQUE" | "OTHER";

export interface CategoryResponse {
	id: number;
	name: string;
	costType: CostType;
	sortOrder: number;
	active: boolean;
	version: number;
}

export interface CategoryCreateRequest {
	name: string;
	costType: CostType;
	sortOrder: number;
}

export interface CategoryUpdateRequest extends CategoryCreateRequest {
	active: boolean;
	version: number;
}

export interface ExpenseRequest {
	expenseDate: string;
	categoryId: number;
	vendor: string;
	amountExclGst: number;
	gstPaid: number;
	paymentMode: PaymentMode;
	reference: string | null;
	note: string | null;
	repeatsMonthly: boolean;
	seriesId?: number | null;
}

export interface ExpenseUpdateRequest extends ExpenseRequest {
	version: number;
}

export interface ExpenseResponse extends ExpenseRequest {
	id: number;
	categoryName: string;
	costType: CostType;
	version: number;
}

/** A prefilled draft for a monthly series. id/version are those of the series' latest expense
 * (used to stop the series); expenseDate is the 1st of the current month. */
export type DueRecurringResponse = ExpenseResponse;

export interface BudgetLineResponse {
	categoryId: number;
	name: string;
	costType: CostType;
	amount: number;
	notes: string | null;
	version: number;
}

export interface BudgetLineRequest {
	amount: number;
	notes: string | null;
	version: number | null;
}

export interface SummaryCategory {
	categoryId: number;
	name: string;
	costType: CostType;
	budget: number;
	spent: number;
	remaining: number;
}

export interface FinanceSummaryResponse {
	financialYear: string;
	categories: SummaryCategory[];
	totalBudget: number;
	totalSpent: number;
	gstPaid: number;
	income: number;
	profit: number;
	activeSchools: number;
	activeStudents: number;
	costPerStudent: number | null;
}

export function listCategories(): Promise<CategoryResponse[]> {
	return platformApi.get(`${BASE}/categories`);
}
export function createCategory(request: CategoryCreateRequest): Promise<CategoryResponse> {
	return platformApi.post(`${BASE}/categories`, request);
}
export function updateCategory(id: number, request: CategoryUpdateRequest): Promise<CategoryResponse> {
	return platformApi.put(`${BASE}/categories/${id}`, request);
}

export function listExpenses(fy: string, categoryId?: number): Promise<ExpenseResponse[]> {
	const query = new URLSearchParams({ fy });
	if (categoryId !== undefined) query.set("categoryId", String(categoryId));
	return platformApi.get(`${BASE}/expenses?${query}`);
}
export function createExpense(request: ExpenseRequest): Promise<ExpenseResponse> {
	return platformApi.post(`${BASE}/expenses`, request);
}
export function updateExpense(id: number, request: ExpenseUpdateRequest): Promise<ExpenseResponse> {
	return platformApi.put(`${BASE}/expenses/${id}`, request);
}
export function stopRepeating(id: number, version: number): Promise<ExpenseResponse> {
	return platformApi.post(`${BASE}/expenses/${id}/stop-repeating`, { version });
}
export function deleteExpense(id: number, version: number): Promise<void> {
	return platformApi.delete(`${BASE}/expenses/${id}?version=${version}`);
}
export function listDueRecurring(): Promise<DueRecurringResponse[]> {
	return platformApi.get(`${BASE}/expenses/due-recurring`);
}

export function listBudget(fy: string): Promise<BudgetLineResponse[]> {
	return platformApi.get(`${BASE}/budget?fy=${encodeURIComponent(fy)}`);
}
export function upsertBudgetLine(fy: string, categoryId: number, request: BudgetLineRequest): Promise<BudgetLineResponse> {
	return platformApi.put(`${BASE}/budget/${fy}/lines/${categoryId}`, request);
}
export function deleteBudgetLine(fy: string, categoryId: number, version: number): Promise<void> {
	return platformApi.delete(`${BASE}/budget/${fy}/lines/${categoryId}?version=${version}`);
}
export function copyBudgetFromPrevious(fy: string): Promise<BudgetLineResponse[]> {
	return platformApi.post(`${BASE}/budget/${fy}/copy-from-previous`);
}

export function getSummary(fy: string): Promise<FinanceSummaryResponse> {
	return platformApi.get(`${BASE}/summary?fy=${encodeURIComponent(fy)}`);
}
