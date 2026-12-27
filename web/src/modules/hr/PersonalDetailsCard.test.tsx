import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalDetailsCard } from "./PersonalDetailsCard";
import * as personsApi from "../../api/persons";

vi.mock("../../api/persons", () => ({ GENDER_OPTIONS: ["Male", "Female", "Other"], updatePerson: vi.fn() }));

const PERSON = {
	id: 7,
	firstName: "Ravi",
	lastName: "Menon",
	dateOfBirth: "1990-02-03",
	gender: "Male",
	phone: "99999",
	email: "r@x.test",
	photoUrl: null,
	address: "12 Lake Road",
	status: "ACTIVE",
};

describe("PersonalDetailsCard", () => {
	afterEach(() => vi.clearAllMocks());

	it("sends an empty string for a cleared phone, email and address so the PATCH actually clears them", async () => {
		vi.mocked(personsApi.updatePerson).mockResolvedValue({ ...PERSON, phone: null });
		const onSaved = vi.fn();
		render(<PersonalDetailsCard person={PERSON} canEdit onSaved={onSaved} />);

		fireEvent.click(screen.getByRole("button", { name: "Edit personal details" }));
		fireEvent.change(await screen.findByLabelText("Phone"), { target: { value: "" } });
		fireEvent.change(screen.getByLabelText("Email"), { target: { value: "" } });
		fireEvent.change(screen.getByLabelText("Address"), { target: { value: "" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(onSaved).toHaveBeenCalled());
		expect(personsApi.updatePerson).toHaveBeenCalledWith(7, expect.objectContaining({ phone: "", email: "", address: "", dateOfBirth: "1990-02-03" }));
	});

	it("shows no edit pencil without permission and labels contact fields on request", () => {
		render(<PersonalDetailsCard person={PERSON} canEdit={false} onSaved={vi.fn()} contactLabelPrefix="Contact " />);
		expect(screen.queryByRole("button", { name: "Edit personal details" })).not.toBeInTheDocument();
		expect(screen.getByText("Contact email")).toBeInTheDocument();
		expect(screen.getByText("Contact phone")).toBeInTheDocument();
	});
});
