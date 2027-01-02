import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobDetailsCard } from "./JobDetailsCard";
import * as staffApi from "../../api/staffProfiles";

vi.mock("../../api/staffProfiles", () => ({ updateStaffProfile: vi.fn(), getStaffProfile: vi.fn() }));

const PROFILE = {
	id: 3,
	personId: 7,
	address: null,
	campusId: 1,
	employeeCode: "EMP-1",
	designationId: 1,
	designationName: "Teacher",
	departmentId: null,
	departmentName: null,
	reportingManagerId: null,
	dateOfJoining: "2020-06-01",
	employmentType: "PART_TIME",
	status: "ACTIVE",
	access: null,
	invite: null,
};
const OTHER = { ...PROFILE, id: 4, personId: 8, employeeCode: "EMP-2" };
const CAMPUSES = [
	{ id: 1, name: "North" },
	{ id: 2, name: "South" },
] as never[];

function renderCard(overrides: Partial<typeof PROFILE> = {}) {
	const onSaved = vi.fn();
	render(
		<JobDetailsCard
			profile={{ ...PROFILE, ...overrides }}
			staff={[PROFILE, OTHER]}
			persons={[
				{ id: 7, firstName: "Ravi", lastName: "Menon" },
				{ id: 8, firstName: "Asha", lastName: "Nair" },
			] as never[]}
			campuses={CAMPUSES}
			departments={[]}
			designations={[{ id: 1, name: "Teacher", status: "ACTIVE" }]}
			canEdit
			onSaved={onSaved}
		/>,
	);
	return onSaved;
}

describe("JobDetailsCard", () => {
	afterEach(() => vi.clearAllMocks());

	it("shows the employment type as words, not the raw key", () => {
		renderCard();
		expect(screen.getByText("Part time")).toBeInTheDocument();
		expect(screen.queryByText("PART_TIME")).not.toBeInTheDocument();
	});

	it("sends effectiveDate null when only non-assignment fields change", async () => {
		vi.mocked(staffApi.updateStaffProfile).mockResolvedValue(PROFILE as never);
		const onSaved = renderCard();

		fireEvent.click(screen.getByRole("button", { name: "Edit job details" }));
		fireEvent.change(await screen.findByLabelText(/Staff ID/), { target: { value: "EMP-9" } });
		expect(screen.queryByLabelText(/Effective from/)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(onSaved).toHaveBeenCalled());
		expect(staffApi.updateStaffProfile).toHaveBeenCalledWith(3, expect.objectContaining({ employeeCode: "EMP-9", effectiveDate: null, campusId: 1 }));
	});

	it("requires an Effective from date when the campus changes", async () => {
		vi.mocked(staffApi.updateStaffProfile).mockResolvedValue(PROFILE as never);
		renderCard();

		fireEvent.click(screen.getByRole("button", { name: "Edit job details" }));
		fireEvent.mouseDown(await screen.findByLabelText("Campus"));
		fireEvent.click(await screen.findByRole("option", { name: "South" }));

		const date = await screen.findByLabelText(/Effective from/);
		expect(date).toBeRequired();
		fireEvent.change(date, { target: { value: "" } });
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(date, { target: { value: "2026-12-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(staffApi.updateStaffProfile).toHaveBeenCalledWith(3, expect.objectContaining({ campusId: 2, effectiveDate: "2026-12-01" })));
	});

	it("offers other staff by name and staff ID as the manager, never the person themself", async () => {
		renderCard();
		fireEvent.click(screen.getByRole("button", { name: "Edit job details" }));
		fireEvent.mouseDown(await screen.findByLabelText("Reports to"));
		expect(await screen.findByRole("option", { name: "Asha Nair (EMP-2)" })).toBeInTheDocument();
		expect(screen.queryByRole("option", { name: "Ravi Menon (EMP-1)" })).not.toBeInTheDocument();
	});

	it("disables campus, department and designation for staff who have left", async () => {
		renderCard({ status: "RESIGNED" });
		fireEvent.click(screen.getByRole("button", { name: "Edit job details" }));
		await screen.findByLabelText("Campus");
		expect(screen.getByLabelText("Campus")).toHaveAttribute("aria-disabled", "true");
	});
});
