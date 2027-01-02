import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PriceListResponse } from "../api/priceList";
import { PriceCalculatorPanel } from "./PriceCalculatorPanel";

const LIST: PriceListResponse = {
	listVersion: 3,
	publishedAt: "2026-01-01T00:00:00Z",
	publishedByEmail: null,
	changeNote: null,
	minimumAnnualAmount: 20000,
	setupFee: 10000,
	termsPerYear: 3,
	quoteTerms: "",
	packs: [
		{ code: "CORE", name: "Core", description: null, core: true, pricePerStudentPerYear: 100, sortOrder: 1, modules: [] },
		{ code: "STAFF", name: "Staff", description: null, core: false, pricePerStudentPerYear: 15, sortOrder: 2, modules: [] },
	],
	discountSlabs: [{ minStudents: 2000, discountPercent: 10 }],
	availableModules: [],
};

const setStudents = (v: string) => fireEvent.change(screen.getByLabelText("Number of students"), { target: { value: v } });

describe("PriceCalculatorPanel", () => {
	it("shows Core checked and disabled", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		const core = screen.getByLabelText(/^Core/) as HTMLInputElement;
		expect(core.checked).toBe(true);
		expect(core.disabled).toBe(true);
	});

	it("quotes 1000 students with Staff at 1,15,000 a year", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		setStudents("1000");
		fireEvent.click(screen.getByLabelText(/^Staff/));
		expect(screen.getByText("Yearly value (excl. GST)").nextSibling?.textContent).toBe("₹1,15,000");
	});

	it("applies the slab at its minimum and lets an override replace it", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		setStudents("1999");
		expect(screen.getByText("Slab discount applied: 0%")).toBeTruthy();
		setStudents("2000");
		expect(screen.getByText("Slab discount applied: 10%")).toBeTruthy();
		expect(screen.getByText("Discount").nextSibling?.textContent).toBe("10%");
		fireEvent.change(screen.getByLabelText("Discount %"), { target: { value: "5" } });
		expect(screen.getByText("Discount").nextSibling?.textContent).toBe("5%");
	});

	it("adds a minimum top-up line for small schools only", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		setStudents("50");
		expect(screen.getByText(/Minimum top-up/)).toBeTruthy();
		expect(screen.getByText("Yearly value (excl. GST)").nextSibling?.textContent).toBe("₹20,000");
		setStudents("1000");
		expect(screen.queryByText(/Minimum top-up/)).toBeNull();
	});

	it("divides the yearly value by terms per year", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		setStudents("300");
		fireEvent.mouseDown(screen.getByRole("combobox"));
		fireEvent.click(screen.getByRole("option", { name: "Per term" }));
		expect(screen.getByText("Per term (excl. GST)").nextSibling?.textContent).toBe("₹10,000");
	});

	it("shows an error for 0 students", () => {
		render(<PriceCalculatorPanel list={LIST} />);
		setStudents("0");
		expect(screen.getByText(/Students must be a whole number/)).toBeTruthy();
	});

	it("shows an info alert when there is no price list", () => {
		render(<PriceCalculatorPanel list={null} />);
		expect(screen.getByText(/No price list is published/)).toBeTruthy();
	});
});
