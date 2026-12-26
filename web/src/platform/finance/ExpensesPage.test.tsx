import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ExpensesPage } from "./ExpensesPage";
import { apiFyOf } from "./financeUtils";

const FY = apiFyOf(new Date());
const BASE = "http://localhost:8080/api/v1/platform/finance";

const categories = [
	{ id: 1, name: "AWS base", costType: "SHARED_FIXED", sortOrder: 1, active: true, version: 0 },
	{ id: 2, name: "Training", costType: "PER_SCHOOL", sortOrder: 2, active: true, version: 0 },
];
const summary = {
	financialYear: FY,
	categories: [
		{ categoryId: 1, name: "AWS base", costType: "SHARED_FIXED", budget: 235200, spent: 20000, remaining: 215200 },
		{ categoryId: 2, name: "Training", costType: "PER_SCHOOL", budget: 18000, spent: 20000, remaining: -2000 },
	],
	totalBudget: 412200,
	totalSpent: 40000,
	gstPaid: 7200,
	income: 100000,
	profit: 60000,
	activeSchools: 3,
	activeStudents: 900,
	costPerStudent: 44.44,
};
const budgetLines = [{ categoryId: 1, name: "AWS base", costType: "SHARED_FIXED", amount: 235200, notes: null, version: 4 }];
const expense = {
	id: 10, expenseDate: "2026-12-01", categoryId: 1, categoryName: "AWS base", costType: "SHARED_FIXED", vendor: "Amazon", amountExclGst: 20000,
	gstPaid: 3600, paymentMode: "CARD", reference: "INV-1", note: null, repeatsMonthly: true, seriesId: 10, version: 2,
};
const dueItem = { ...expense, id: 10, expenseDate: "2027-01-01" };

type Handler = (url: string, init: RequestInit) => { status?: number; body?: unknown } | undefined;
let calls: { method: string; url: string; body: unknown }[];

function mockFetch(override?: Handler, dueItems: unknown[] = []) {
	calls = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit = {}) => {
			const method = init.method ?? "GET";
			calls.push({ method, url, body: init.body ? JSON.parse(init.body as string) : undefined });
			const custom = override?.(url, init);
			if (custom) return new Response(JSON.stringify(custom.body ?? {}), { status: custom.status ?? 200 });
			let body: unknown = {};
			if (url.startsWith(`${BASE}/categories`)) body = categories;
			else if (url.startsWith(`${BASE}/expenses/due-recurring`)) body = dueItems;
			else if (url.startsWith(`${BASE}/expenses`) && method === "GET") body = [expense];
			else if (url.startsWith(`${BASE}/budget`) && method === "GET") body = budgetLines;
			else if (url.startsWith(`${BASE}/summary`)) body = summary;
			return new Response(JSON.stringify(body), { status: 200 });
		}),
	);
}

const find = (method: string, part: string) => calls.find((c) => c.method === method && c.url.includes(part));

function renderPage() {
	return render(
		<MemoryRouter>
			<ExpensesPage />
		</MemoryRouter>,
	);
}

beforeEach(() => mockFetch());
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("ExpensesPage", () => {
	it("renders the summary figures", async () => {
		renderPage();
		expect(await screen.findByText("₹4,12,200")).toBeInTheDocument();
		expect(screen.getByText("₹1,00,000")).toBeInTheDocument();
		expect(screen.getByText("₹60,000")).toBeInTheDocument();
		expect(screen.getByText("₹44.44")).toBeInTheDocument();
		expect(screen.getByText(/GST paid \(input credit\): ₹7,200/)).toBeInTheDocument();
		expect(screen.getByText(/3 active schools · 900 students/)).toBeInTheDocument();
		expect(calls.some((c) => c.url.includes(`/summary?fy=${FY}`))).toBe(true);
		expect(screen.queryByText("Due this month")).not.toBeInTheDocument();
	});

	it("Record in the due-this-month card posts the expense with seriesId", async () => {
		mockFetch(undefined, [dueItem]);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Record" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.click(within(dialog).getByRole("button", { name: "Record" }));
		await waitFor(() => expect(find("POST", "/finance/expenses")).toBeDefined());
		const post = find("POST", "/finance/expenses")!;
		expect(post.url).toBe(`${BASE}/expenses`);
		expect(post.body).toMatchObject({ seriesId: 10, expenseDate: "2027-01-01", categoryId: 1, vendor: "Amazon", amountExclGst: 20000, repeatsMonthly: true });
	});

	it("Stop repeating posts to the stop-repeating endpoint with the version and nothing else", async () => {
		mockFetch(undefined, [dueItem]);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Stop repeating" }));
		await waitFor(() => expect(find("POST", "/expenses/10/stop-repeating")).toBeDefined());
		expect(find("POST", "/expenses/10/stop-repeating")!.url).toBe(`${BASE}/expenses/10/stop-repeating`);
		expect(find("POST", "/expenses/10/stop-repeating")!.body).toEqual({ version: 2 });
		expect(calls.some((c) => c.method === "PUT")).toBe(false);
	});

	it("adding an expense posts the entered values", async () => {
		renderPage();
		await screen.findByText("₹4,12,200");
		fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.mouseDown(within(dialog).getByLabelText("Category"));
		fireEvent.click(within(screen.getByRole("listbox")).getByText("Training"));
		fireEvent.change(within(dialog).getByLabelText("Date"), { target: { value: "2026-12-20" } });
		fireEvent.change(within(dialog).getByLabelText("Paid to (vendor)"), { target: { value: "Indigo" } });
		fireEvent.change(within(dialog).getByLabelText("Amount (excl. GST) ₹"), { target: { value: "5000" } });
		fireEvent.change(within(dialog).getByLabelText("GST paid ₹"), { target: { value: "250" } });
		fireEvent.click(within(dialog).getByLabelText("Repeats monthly"));
		fireEvent.click(within(dialog).getByRole("button", { name: "Add expense" }));
		await waitFor(() => expect(find("POST", "/finance/expenses")).toBeDefined());
		expect(find("POST", "/finance/expenses")!.body).toEqual({
			expenseDate: "2026-12-20", categoryId: 2, vendor: "Indigo", amountExclGst: 5000, gstPaid: 250,
			paymentMode: "BANK_TRANSFER", reference: null, note: null, repeatsMonthly: true,
		});
	});

	it("editing a budget amount puts it with the line version", async () => {
		renderPage();
		await screen.findByText("₹4,12,200");
		fireEvent.click(screen.getByRole("tab", { name: "Budget" }));
		const input = await screen.findByLabelText("Budget for AWS base");
		fireEvent.change(input, { target: { value: "250000" } });
		fireEvent.blur(input);
		await waitFor(() => expect(find("PUT", "/budget/")).toBeDefined());
		const put = find("PUT", "/budget/")!;
		expect(put.url).toBe(`${BASE}/budget/${FY}/lines/1`);
		expect(put.body).toEqual({ amount: 250000, notes: null, version: 4 });
		expect(screen.getByRole("button", { name: "Copy from last year" })).toBeDisabled();
	});

	it("a 409 shows the stale alert", async () => {
		mockFetch((_url, init) => (init.method === "DELETE" ? { status: 409, body: { error: "stale" } } : undefined));
		renderPage();
		fireEvent.click(await screen.findByLabelText("Delete expense 10"));
		fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
		expect(await screen.findByText(/Someone else changed this/)).toBeInTheDocument();
		expect(find("DELETE", "/expenses/10?version=2")).toBeDefined();
	});
});
