import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ structures: [] as unknown[] }));
vi.mock("../../layout/selectedAcademicYear", () => ({ useSelectedAcademicYearId: () => 5 }));
vi.mock("../../layout/selectedCampus", () => ({
	useSelectedCampusId: () => null,
	useCampusFiltered: <T,>(items: T[]) => items,
}));
vi.mock("../../utils/useSchoolClassLabel", () => ({ useSchoolClassLabel: () => (c: { id: number }) => `Grade ${c.id}` }));
vi.mock("../../api/schoolClasses", () => ({
	listSchoolClasses: () => Promise.resolve([
			{ id: 6, academicYearId: 4, campusId: 1, gradeLevelId: 1, displayName: null, status: "ACTIVE" },
			{ id: 7, academicYearId: 5, campusId: 1, gradeLevelId: 1, displayName: null, status: "ACTIVE" },
			{ id: 8, academicYearId: 5, campusId: 1, gradeLevelId: 2, displayName: null, status: "ACTIVE" },
		]),
}));
vi.mock("../../api/feeCategories", () => ({
	listFeeCategories: () =>
		Promise.resolve([
			{ id: 1, name: "Tuition", requiredAtAdmission: false },
			{ id: 2, name: "Admission", requiredAtAdmission: true },
			{ id: 3, name: "Lab", requiredAtAdmission: false },
		]),
}));
vi.mock("../../api/feeStructureGroups", () => ({ listFeeStructureGroups: vi.fn(() => Promise.resolve([{ id: 9, name: "g" }])) }));
vi.mock("../../api/feeStructures", () => ({ listFeeStructures: () => Promise.resolve(held.structures) }));

import { listFeeStructureGroups } from "../../api/feeStructureGroups";
import { FeeStructuresPanel } from "./FeeStructuresPanel";

const line = (id: number, feeCategoryId: number, appliesTo: string | null, installments = 1) => ({
	id,
	feeStructureGroupId: 9,
	feeCategoryId,
	amount: 1250000,
	status: "ACTIVE",
	paymentFrequency: "ONE_SHOT",
	oneShotDiscountAmount: null,
	appliesTo,
	installments: Array.from({ length: installments }, (_, i) => ({ id: i, installmentNumber: i + 1, dueDate: "2026-07-01", amount: 1 })),
});

const onClassMenuClose = vi.fn();
const panel = (classMenuAnchor: HTMLElement | null = null) => (
	<FeeStructuresPanel categoriesVersion={0} feesVersion={0} classMenuAnchor={classMenuAnchor} onClassMenuClose={onClassMenuClose} />
);

describe("FeeStructuresPanel", () => {
	beforeEach(() => {
		held.structures = [];
	});

	it("switches class from the class list, which holds only the top-bar year's classes", async () => {
		render(panel(document.body));
		const names = (await screen.findAllByRole("menuitem", { name: /Grade/ })).map((item) => item.textContent);
		expect(names).toEqual(["Grade 7", "Grade 8"]);
		fireEvent.click(screen.getByRole("menuitem", { name: "Grade 8" }));
		await waitFor(() => expect(listFeeStructureGroups).toHaveBeenLastCalledWith(5, 8));
		expect(onClassMenuClose).toHaveBeenCalled();
	});

	it("says there are no fees for an empty class, opening on the first class", async () => {
		render(panel());
		expect(await screen.findByText("No fees for this class yet.")).toBeInTheDocument();
		expect(screen.getByRole("heading", { name: "Grade 7" })).toBeInTheDocument();
	});

	it("labels Applies to, including older lines with no audience", async () => {
		held.structures = [line(1, 1, "EVERYONE"), line(2, 1, "CLASS", 3), line(3, 1, "STUDENT"), line(4, 2, null), line(5, 3, null)];
		render(panel());
		await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(6));
		const rows = screen.getAllByRole("row");
		const cells = (i: number) => within(rows[i]).getAllByRole("cell").map((c) => c.textContent);
		expect(cells(1)).toEqual(["Tuition", "₹12,50,000", "2026-07-01", "Everyone"]);
		expect(cells(2)[2]).toBe("3 installments");
		expect(cells(2)[3]).toBe("Class");
		expect(cells(3)[3]).toBe("Student");
		expect(cells(4)[3]).toBe("At admission");
		expect(cells(5)[3]).toBe("Assigned manually");
	});
});
