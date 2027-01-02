import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { UserDetailPage } from "./UserDetailPage";

vi.mock("../../api/memberships", () => ({
	listMemberships: vi.fn(async () => []),
	grantMembership: vi.fn(),
	revokeMembership: vi.fn(),
}));
vi.mock("../../api/users", () => ({
	getUser: vi.fn(async (id: number) => ({ id, email: "x@x.test", phone: null, status: "ACTIVE" })),
	changeUserStatus: vi.fn(),
	updateUser: vi.fn(),
}));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn(async () => []) }));
vi.mock("../../api/departments", () => ({ listDepartments: vi.fn(async () => []) }));
vi.mock("../../api/designations", () => ({ listDesignations: vi.fn(async () => []) }));
vi.mock("../../api/persons", () => ({ GENDER_OPTIONS: ["Male", "Female", "Other"], listPersons: vi.fn(async () => []), updatePerson: vi.fn() }));
vi.mock("../../api/roles", () => ({ listRoles: vi.fn(async () => []) }));
vi.mock("../../api/auditLogs", () => ({ getAuditLogs: vi.fn(async () => ({ content: [] })) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn(async () => []) }));

function signedInAs(userId: number) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		session: { userId },
		hasAnyPermission: () => true,
		hasPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderUser(id: number) {
	render(
		<MemoryRouter initialEntries={[`/settings/members/${id}`]}>
			<Routes>
				<Route path="/settings/members/:userId" element={<UserDetailPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("UserDetailPage - granting roles to yourself", () => {
	afterEach(() => vi.restoreAllMocks());

	it("hides Grant role on your own login and explains why behind an info button", async () => {
		signedInAs(5);
		renderUser(5);
		const info = await screen.findByRole("button", { name: "Why can't I add roles here?" });
		expect(screen.queryByRole("button", { name: "Grant role" })).not.toBeInTheDocument();
		fireEvent.mouseOver(info);
		expect(await screen.findByText(/No one can add roles to their own login/)).toBeInTheDocument();
	});

	it("still offers Grant role on someone else's login", async () => {
		signedInAs(5);
		renderUser(6);
		expect(await screen.findByRole("button", { name: "Grant role" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Why can't I add roles here?" })).not.toBeInTheDocument();
	});
});
