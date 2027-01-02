import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/feeCategories", () => ({
	listFeeCategories: vi.fn(),
	updateFeeCategory: vi.fn(),
	deleteFeeCategory: vi.fn(),
}));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: () => true }) }));

import { ApiError } from "../../api/client";
import { deleteFeeCategory, listFeeCategories, updateFeeCategory, type FeeCategoryResponse } from "../../api/feeCategories";
import { FeeCategoriesPanel } from "./FeeCategoriesPanel";

const TUITION: FeeCategoryResponse = {
	id: 5, code: "TUITION", name: "Tuition Fee", description: null, status: "ACTIVE", categoryType: "GENERAL", requiredAtAdmission: false,
};const BED: FeeCategoryResponse = { ...TUITION, id: 6, code: "HOSTEL", name: "Hostel Fee", categoryType: "HOSTEL" };
const onChanged = vi.fn();

async function choose(action: "Edit" | "Delete") {
	fireEvent.click(await screen.findByRole("button", { name: "Actions for Tuition Fee" }));
	fireEvent.click(await screen.findByRole("menuitem", { name: action }));
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(listFeeCategories).mockResolvedValue([TUITION, BED]);
	render(<FeeCategoriesPanel version={0} onChanged={onChanged} />);
});

describe("FeeCategoriesPanel", () => {
	it("marks a hostel category with a Hostel chip", async () => {
		expect(await screen.findByText("Hostel")).toBeInTheDocument();
	});

	it("edits name, description and the admission setting from the menu", async () => {
		vi.mocked(updateFeeCategory).mockResolvedValue(TUITION);
		await choose("Edit");
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Annual Fee" } });
		fireEvent.change(screen.getByLabelText(/Description/), { target: { value: "Yearly" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Part of the admission fee" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateFeeCategory).toHaveBeenCalledWith(5, { name: "Annual Fee", description: "Yearly", requiredAtAdmission: true }));
	});

	it("deletes only after confirming", async () => {
		vi.mocked(deleteFeeCategory).mockResolvedValue(undefined);
		await choose("Delete");
		expect(deleteFeeCategory).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		await waitFor(() => expect(deleteFeeCategory).toHaveBeenCalledWith(5));
		await waitFor(() => expect(screen.queryByText("Delete Tuition Fee?")).not.toBeInTheDocument());
	});

	it("keeps the dialog open and says why when the category is in use", async () => {
		vi.mocked(deleteFeeCategory).mockRejectedValue(new ApiError(409, "Tuition Fee can't be deleted because it is already used in a class's fees"));
		await choose("Delete");
		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(await screen.findByText(/already used in a class's fees/)).toBeInTheDocument();
		expect(onChanged).not.toHaveBeenCalled();
	});
});
