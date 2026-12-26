import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PricingCard } from "./PricingCard";
import * as priceListApi from "./priceListApi";

const LIST: priceListApi.MarketingPriceList = {
	listVersion: 1,
	currency: "INR",
	gstRatePercent: 18,
	minimumAnnualAmount: 20000,
	setupFee: 5000,
	termsPerYear: 1,
	quoteTerms: "Quote valid for 30 days.",
	packs: [
		{ code: "CORE", name: "Core", description: null, core: true, pricePerStudentPerYear: 40, sortOrder: 1, modules: [{ code: "STUDENTS", label: "Students" }] },
		{ code: "STAFF", name: "Staff", description: null, core: false, pricePerStudentPerYear: 20, sortOrder: 2, modules: [{ code: "HR", label: "HR" }] },
	],
	discountSlabs: [],
};

function renderCard() {
	return render(
		<MemoryRouter>
			<PricingCard />
		</MemoryRouter>,
	);
}

describe("PricingCard", () => {
	afterEach(() => vi.restoreAllMocks());

	it("shows Core checked and disabled", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(LIST);
		renderCard();
		const core = await screen.findByRole("checkbox", { name: /core/i });
		expect(core).toBeChecked();
		expect(core).toBeDisabled();
	});

	it("updates the total when a pack is ticked", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(LIST);
		renderCard();
		await screen.findByRole("checkbox", { name: /staff/i });
		fireEvent.change(screen.getByLabelText(/number of students/i), { target: { value: "1000" } });
		expect(screen.getByTestId("yearly-total")).toHaveTextContent("₹40,000");
		fireEvent.click(screen.getByRole("checkbox", { name: /staff/i }));
		expect(screen.getByTestId("yearly-total")).toHaveTextContent("₹60,000");
		expect(screen.queryByText(/minimum/i)).not.toBeInTheDocument();
	});

	it("shows the minimum note when the minimum applies", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(LIST);
		renderCard();
		await screen.findByRole("checkbox", { name: /staff/i });
		fireEvent.change(screen.getByLabelText(/number of students/i), { target: { value: "100" } });
		expect(screen.getByText(/minimum ₹20,000\/yr applies/i)).toBeInTheDocument();
		expect(screen.getByTestId("yearly-total")).toHaveTextContent("₹20,000");
	});

	it("rejects an invalid student count", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(LIST);
		renderCard();
		await screen.findByRole("checkbox", { name: /staff/i });
		fireEvent.change(screen.getByLabelText(/number of students/i), { target: { value: "0" } });
		expect(screen.getByText(/whole number from 1 to 1,00,000/i)).toBeInTheDocument();
		expect(screen.queryByTestId("yearly-total")).not.toBeInTheDocument();
	});

	it("links the quote button with students and packs in the query string", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(LIST);
		renderCard();
		await screen.findByRole("checkbox", { name: /staff/i });
		fireEvent.change(screen.getByLabelText(/number of students/i), { target: { value: "500" } });
		fireEvent.click(screen.getByRole("checkbox", { name: /staff/i }));
		expect(screen.getByRole("link", { name: /get a quote for this plan/i })).toHaveAttribute("href", "/contact?students=500&packs=CORE,STAFF");
	});

	it("falls back gracefully when nothing is published (404)", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockResolvedValue(null);
		renderCard();
		expect(await screen.findByText(/contact us for pricing/i)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /get a quote/i })).toHaveAttribute("href", "/contact");
	});

	it("falls back when the request fails", async () => {
		vi.spyOn(priceListApi, "getPublicPriceList").mockRejectedValue(new Error("boom"));
		renderCard();
		await waitFor(() => expect(screen.getByText(/contact us for pricing/i)).toBeInTheDocument());
	});
});
