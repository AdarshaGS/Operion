import { render, screen } from "@testing-library/react";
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
vi.mock("../../api/persons", () => ({ listPersons: vi.fn(async () => []) }));
vi.mock("../../api/roles", () => ({ listRoles: vi.fn(async () => []) }));
vi.mock("../../api/auditLogs", () => ({ getAuditLogs: vi.fn(async () => ({ content: [] })) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn(async () => []) }));
vi.mock("../../api/sessions", () => ({
	listUserSessions: vi.fn(async () => [
		{ id: 1, createdAt: "2026-01-01T10:00:00Z", lastSeenAt: "2026-01-01T11:00:00Z", ipAddress: "1.2.3.4", userAgent: "Mozilla/5.0 Chrome/120 Safari/537", current: false },
	]),
	getUserLoginHistory: vi.fn(async () => ({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 })),
	revokeUserSession: vi.fn(),
	revokeAllUserSessions: vi.fn(),
}));

function signedInWith(permissions: string[]) {
	const has = (code: string) => permissions.includes(code);
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		session: { userId: 99 },
		hasAnyPermission: (codes: string[]) => codes.some(has),
		hasPermission: has,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderUser() {
	render(
		<MemoryRouter initialEntries={["/settings/members/6"]}>
			<Routes>
				<Route path="/settings/members/:userId" element={<UserDetailPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("UserDetailPage - sessions section", () => {
	afterEach(() => vi.restoreAllMocks());

	it("shows sessions read-only without MEMBERSHIP_MANAGE", async () => {
		signedInWith(["MEMBERSHIP_VIEW"]);
		renderUser();
		expect(await screen.findByText("Chrome")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Sign out everywhere" })).not.toBeInTheDocument();
	});

	it("offers Revoke and Sign out everywhere with MEMBERSHIP_MANAGE", async () => {
		signedInWith(["MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE"]);
		renderUser();
		expect(await screen.findByRole("button", { name: "Revoke" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Sign out everywhere" })).toBeInTheDocument();
	});
});
