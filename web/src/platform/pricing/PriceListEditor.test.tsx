import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PriceListEditor } from "./PriceListEditor";
import type { PriceListResponse } from "../api/priceList";

const mod = (code: string, label: string) => ({ code, label });
const list: PriceListResponse = {
	listVersion: 3,
	publishedAt: "2026-12-01T10:00:00",
	publishedByEmail: "a@b.c",
	changeNote: null,
	minimumAnnualAmount: 20000,
	setupFee: 10000,
	termsPerYear: 3,
	quoteTerms: "Terms",
	packs: [
		{ code: "CORE", name: "Core", description: null, core: true, pricePerStudentPerYear: 100, sortOrder: 1, modules: [mod("DASHBOARD", "Dashboard")] },
		{ code: "STAFF", name: "Staff", description: null, core: false, pricePerStudentPerYear: 15, sortOrder: 2, modules: [mod("HR", "HR")] },
	],
	discountSlabs: [{ minStudents: 2000, discountPercent: 10 }],
	availableModules: [mod("DASHBOARD", "Dashboard"), mod("HR", "HR")],
};

function renderEditor(current: PriceListResponse, onPublished = vi.fn()) {
	return render(<PriceListEditor current={current} onCancel={vi.fn()} onPublished={onPublished} onReload={vi.fn()} />);
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("PriceListEditor", () => {
	it("enables Publish for a valid list", () => {
		renderEditor(list);
		expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
	});

	it("disables Publish when there is no core pack", () => {
		renderEditor({ ...list, packs: list.packs.map((p) => ({ ...p, core: false })) });
		expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
		expect(screen.getByText("Choose exactly one Core pack.")).toBeInTheDocument();
	});

	it("disables Publish while a module is not in any pack", () => {
		// HR was removed from every pack: it only shows up because another version's pack still lists it
		const withGap: PriceListResponse = {
			...list,
			packs: [
				{ ...list.packs[0], modules: [mod("DASHBOARD", "Dashboard"), mod("HR", "HR")] },
				{ ...list.packs[1], modules: [] },
			],
		};
		renderEditor(withGap);
		// moving HR out of Core leaves it unassigned
		fireEvent.mouseDown(screen.getAllByLabelText("Modules in this pack")[0]);
		fireEvent.click(screen.getByRole("option", { name: /HR/ }));
		expect(screen.getByRole("button", { name: "Publish", hidden: true })).toBeDisabled();
		expect(screen.getByText(/Not assigned: HR/)).toBeInTheDocument();
	});

	it("offers a module added since the list was published", () => {
		renderEditor({ ...list, availableModules: [...list.availableModules, mod("HOSTEL", "Hostel")] });
		expect(screen.getByText(/Not assigned: Hostel/)).toBeInTheDocument();
		fireEvent.mouseDown(screen.getAllByLabelText("Modules in this pack")[1]);
		fireEvent.click(screen.getByRole("option", { name: /Hostel/ }));
		expect(screen.queryByText(/Not assigned/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Publish", hidden: true })).toBeEnabled();
	});

	it("sends the new version request after confirming", async () => {
		let body: unknown;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_url: string, init: RequestInit = {}) => {
				body = JSON.parse(init.body as string);
				return new Response(JSON.stringify({ ...list, listVersion: 4 }), { status: 201 });
			}),
		);
		const onPublished = vi.fn();
		renderEditor(list, onPublished);
		fireEvent.click(screen.getByRole("button", { name: "Publish" }));
		expect(screen.getByText(/Creates version 4; existing subscriptions keep their prices/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Confirm and publish" }));
		await waitFor(() => expect(onPublished).toHaveBeenCalled());
		expect((body as { basedOnVersion: number }).basedOnVersion).toBe(3);
	});

	it("shows the stale alert on a 409", async () => {
		vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "stale" }), { status: 409 })));
		renderEditor(list);
		fireEvent.click(screen.getByRole("button", { name: "Publish" }));
		fireEvent.click(screen.getByRole("button", { name: "Confirm and publish" }));
		expect(await screen.findByText(/Someone else changed this/)).toBeInTheDocument();
	});
});
