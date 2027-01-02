import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/feeCategories", () => ({ createFeeCategory: vi.fn(), updateFeeCategory: vi.fn() }));

const auth = vi.hoisted(() => ({ hostel: true }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: (m: string) => m === "HOSTEL" && auth.hostel }) }));

import { createFeeCategory, type FeeCategoryResponse } from "../../api/feeCategories";
import { FeeCategoryDialog } from "./FeeCategoryDialog";

const onClose = vi.fn();
const onSaved = vi.fn();
beforeEach(() => {
	vi.clearAllMocks();
	auth.hostel = true;
});

function pickType(label: string) {
	fireEvent.mouseDown(screen.getByRole("combobox", { name: "Fee type" }));
	fireEvent.click(screen.getByRole("option", { name: label }));
}

describe("FeeCategoryDialog", () => {
	it("adds a category, making its code from the name", async () => {
		vi.mocked(createFeeCategory).mockResolvedValue({} as FeeCategoryResponse);
		render(<FeeCategoryDialog category={null} onClose={onClose} onSaved={onSaved} />);
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: " Lab & Library Fee " } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Part of the admission fee" }));
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() =>
			expect(createFeeCategory).toHaveBeenCalledWith({
				code: "LAB_LIBRARY_FEE", name: "Lab & Library Fee", description: null, categoryType: "GENERAL", requiredAtAdmission: true,
			}),
		);
		await waitFor(() => expect(onSaved).toHaveBeenCalled());
	});

	it("never marks a transport fee as part of admission", async () => {
		vi.mocked(createFeeCategory).mockResolvedValue({} as FeeCategoryResponse);
		render(<FeeCategoryDialog category={null} onClose={onClose} onSaved={onSaved} />);
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Bus" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Part of the admission fee" }));
		pickType("Transport");
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() => expect(createFeeCategory).toHaveBeenCalledWith(expect.objectContaining({ categoryType: "TRANSPORT", requiredAtAdmission: false })));
	});

	it("adds a hostel fee, never part of admission, when the hostel module is on", async () => {
		vi.mocked(createFeeCategory).mockResolvedValue({} as FeeCategoryResponse);
		render(<FeeCategoryDialog category={null} onClose={onClose} onSaved={onSaved} />);
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Hostel" } });
		pickType("Hostel");
		expect(screen.queryByRole("checkbox", { name: "Part of the admission fee" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() => expect(createFeeCategory).toHaveBeenCalledWith(expect.objectContaining({ categoryType: "HOSTEL", requiredAtAdmission: false })));
	});

	it("does not offer hostel when the module is off", () => {
		auth.hostel = false;
		render(<FeeCategoryDialog category={null} onClose={onClose} onSaved={onSaved} />);
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Fee type" }));
		expect(screen.queryByRole("option", { name: "Hostel" })).not.toBeInTheDocument();
		expect(screen.getByRole("option", { name: "Transport" })).toBeInTheDocument();
	});

	it("stays open with a message when saving fails", async () => {
		vi.mocked(createFeeCategory).mockRejectedValue(new Error("offline"));
		render(<FeeCategoryDialog category={null} onClose={onClose} onSaved={onSaved} />);
		fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Lab" } });
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		expect(await screen.findByText("Failed to save the fee category")).toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();
	});
});
