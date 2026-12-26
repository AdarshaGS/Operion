import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { listMemberships } from "../../api/memberships";
import { UsersPanel } from "./UsersPanel";

vi.mock("../../api/memberships", () => ({ listMemberships: vi.fn(), revokeMembership: vi.fn() }));
vi.mock("../../api/users", () => ({ changeUserStatus: vi.fn(), resendInvite: vi.fn() }));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn(async () => []) }));
vi.mock("../../api/roles", () => ({
	listRoles: vi.fn(async () => [{ id: 3, name: "Teacher role", status: "ACTIVE", permissionCodes: [] }]),
}));
vi.mock("../../api/persons", () => ({
	listPersons: vi.fn(async () => [
		{ id: 1, firstName: "Asha", lastName: "Nair", email: "asha@x.test", phone: "999" },
		{ id: 2, firstName: "Bala", lastName: "Rao", email: null, phone: null },
		{ id: 3, firstName: "Chitra", lastName: "Iyer", email: null, phone: null },
		{ id: 4, firstName: "Dev", lastName: "Left", email: null, phone: null },
	]),
}));
vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn(),
}));

const staff = (id: number, personId: number, extra: object = {}) => ({
	id,
	personId,
	employeeCode: `EMP-${id}`,
	dateOfJoining: "2026-01-01",
	status: "ACTIVE",
	access: { hasAccess: false, membershipId: null, roleName: null, status: null },
	invite: null,
	...extra,
});

const membership = (extra: object = {}) => ({
	id: 1,
	userId: 10,
	personId: 77,
	personName: "Zed Outsider",
	email: "zed@x.test",
	phone: null,
	roleId: 3,
	roleName: "Teacher role",
	campusId: null,
	departmentId: null,
	departmentName: null,
	status: "ACTIVE",
	memberStatus: "ACTIVE",
	memberId: "OLD-COPY",
	joiningDate: null,
	lastLoginAt: null,
	hasStaffProfile: false,
	owner: false,
	rolePortal: false,
	...extra,
});

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
		hasPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderPanel() {
	return render(
		<MemoryRouter initialEntries={["/members"]}>
			<UsersPanel />
		</MemoryRouter>,
	);
}

beforeEach(async () => {
	const staffApi = await import("../../api/staffProfiles");
	vi.mocked(listMemberships).mockResolvedValue([membership()] as Awaited<ReturnType<typeof listMemberships>>);
	vi.mocked(staffApi.listStaffProfiles).mockResolvedValue([
		staff(1, 1),
		staff(2, 2, { access: { hasAccess: true, membershipId: 5, roleName: "Teacher role", status: "ACTIVE" } }),
		staff(3, 3),
		staff(4, 4, { status: "RESIGNED" }),
	] as Awaited<ReturnType<typeof staffApi.listStaffProfiles>>);
});
afterEach(() => vi.restoreAllMocks());

describe("UsersPanel actions", () => {
	it("has no login-creation buttons, stat cards, caption or info button for an HR_STAFF_MANAGE caller", async () => {
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE", "HR_VIEW", "HR_STAFF_MANAGE");
		renderPanel();

		await screen.findByText("No HR profile");
		expect(screen.queryByRole("button", { name: "Give access to staff member" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add non-staff login" })).not.toBeInTheDocument();
		expect(screen.queryByText("Total members")).not.toBeInTheDocument();
		expect(screen.queryByText("Pending")).not.toBeInTheDocument();
		expect(screen.queryByText(/Logins are created from HR/)).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "How are logins created?" })).not.toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /add a staff member/i })).not.toBeInTheDocument();
	});

	it("links No HR profile to /hr/staff/new?personId= for the existing person", async () => {
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE", "HR_VIEW", "HR_STAFF_MANAGE");
		renderPanel();

		const chip = (await screen.findByText("No HR profile")).closest("a");
		expect(chip).toHaveAttribute("href", "/hr/staff/new?personId=77");
	});

	it("shows the staff profile's employee code instead of the membership copy", async () => {
		const staffApi = await import("../../api/staffProfiles");
		vi.mocked(listMemberships).mockResolvedValue([membership({ personId: 1, hasStaffProfile: true })] as Awaited<ReturnType<typeof listMemberships>>);
		vi.mocked(staffApi.listStaffProfiles).mockResolvedValue([staff(1, 1)] as Awaited<ReturnType<typeof staffApi.listStaffProfiles>>);
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE", "HR_VIEW", "HR_STAFF_MANAGE");
		renderPanel();

		expect(await screen.findByText("Staff ID: EMP-1")).toBeInTheDocument();
		expect(screen.queryByText("OLD-COPY")).not.toBeInTheDocument();
	});
});

describe("UsersPanel permissions", () => {
	it("shows the No HR profile chip without a link", async () => {
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE", "HR_VIEW");
		renderPanel();

		const chip = await screen.findByText("No HR profile");
		expect(chip.closest("a")).toBeNull();
		expect(screen.queryByRole("button", { name: "How are logins created?" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add non-staff login" })).not.toBeInTheDocument();
	});

	it("without HR_VIEW falls back to the membership staff ID", async () => {
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE");
		renderPanel();

		expect(await screen.findByText("Staff ID: OLD-COPY")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /add a staff member/ })).not.toBeInTheDocument();
	});
});
