import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { StaffProfilesPanel } from "./StaffProfilesPanel";

function profile(id: number, code: string, access: unknown) {
	return { id, personId: id, employeeCode: code, designationName: "Teacher", employmentType: "FULL_TIME", status: "ACTIVE", access };
}

vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn().mockResolvedValue([
		profile(1, "E1", { hasAccess: true, membershipId: 9, roleName: "Teacher", status: "ACTIVE" }),
		profile(2, "E2", { hasAccess: false, membershipId: 10, roleName: "Teacher", status: "INVITED" }),
		profile(3, "E3", { hasAccess: false, membershipId: null, roleName: null, status: null }),
	]),
}));
vi.mock("../../api/persons", () => ({
	listPersons: vi.fn().mockResolvedValue([1, 2, 3].map((id) => ({ id, firstName: `P${id}`, lastName: "X" }))),
}));
vi.mock("../../api/memberships", () => ({ listMemberships: vi.fn().mockResolvedValue([]) }));

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
});

describe("StaffProfilesPanel Login column", () => {
	it("shows role name, Invited, or a dash as plain text", async () => {
		render(
			<MemoryRouter>
				<StaffProfilesPanel />
			</MemoryRouter>,
		);
		const rows = await screen.findAllByRole("row");
		expect(screen.getByRole("columnheader", { name: "Login" })).toBeInTheDocument();
		const cells = (code: string) => within(rows.find((r) => r.textContent?.includes(code))!).getAllByRole("cell");
		// Columns: Staff ID, Name, Designation, Employment type, Login, Status
		expect(cells("E1")[4]).toHaveTextContent("Teacher");
		expect(cells("E2")[4]).toHaveTextContent("Invited");
		expect(cells("E3")[4]).toHaveTextContent("—");
	});

	it("has no duplicate Staff title and a plain Add button", async () => {
		render(
			<MemoryRouter>
				<StaffProfilesPanel />
			</MemoryRouter>,
		);
		expect(await screen.findByRole("button", { name: "Add" })).toBeInTheDocument();
		expect(screen.queryByRole("heading", { name: "Staff" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add staff" })).not.toBeInTheDocument();
	});
});
