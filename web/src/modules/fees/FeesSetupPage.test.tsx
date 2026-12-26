import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock("../../auth/useCan", () => ({ useCan: (...codes: string[]) => codes.some((c) => held.codes.includes(c)) }));
vi.mock("../../layout/selectedAcademicYear", () => ({ useSelectedAcademicYearId: () => 5 }));
vi.mock("./AddFeeDialog", () => ({ AddFeeDialog: ({ academicYearId }: { academicYearId: number }) => <div>add fee for year {academicYearId}</div> }));
vi.mock("./FeeCategoryDialog", () => ({ FeeCategoryDialog: () => <div>add category dialog</div> }));
vi.mock("./FeeStructuresPanel", () => ({
	FeeStructuresPanel: ({ classMenuAnchor }: { classMenuAnchor: HTMLElement | null }) => <div>class list {classMenuAnchor ? "open" : "closed"}</div>,
}));
vi.mock("./FeeCategoriesPanel", () => ({ FeeCategoriesPanel: () => null }));
vi.mock("./AdmissionFeeSettingsPanel", () => ({ AdmissionFeeSettingsPanel: () => null }));

import { FeesSetupPage } from "./FeesSetupPage";

const ADD_FEE = ["FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE"];

function openMenu() {
	const view = render(<MemoryRouter><FeesSetupPage /></MemoryRouter>);
	fireEvent.click(screen.getByRole("button", { name: "Fee structure actions" }));
	return view;
}

describe("FeesSetupPage menu", () => {
	beforeEach(() => {
		held.codes = [...ADD_FEE, "FEE_CATEGORY_MANAGE"];
	});

	it("offers the class filter, Add fee and Add category, in that order", () => {
		openMenu();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Filter by class", "Add fee", "Add category"]);
	});

	it("opens the class list", () => {
		openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Filter by class" }));
		expect(screen.getByText("class list open")).toBeInTheDocument();
	});

	it("adds a fee for the top-bar year", () => {
		openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Add fee" }));
		expect(screen.getByText("add fee for year 5")).toBeInTheDocument();
	});

	it("opens Add category", () => {
		openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Add category" }));
		expect(screen.getByText("add category dialog")).toBeInTheDocument();
	});

	it("shows Add fee only with all three permissions", () => {
		for (const missing of ADD_FEE) {
			held.codes = [...ADD_FEE, "FEE_CATEGORY_MANAGE"].filter((c) => c !== missing);
			const view = openMenu();
			expect(screen.queryByRole("menuitem", { name: "Add fee" })).toBeNull();
			view.unmount();
		}
	});
});
