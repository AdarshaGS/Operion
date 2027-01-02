import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { UserDetailPage } from "./UserDetailPage";
import * as sessionsApi from "../../api/sessions";

vi.mock("../../api/memberships", () => ({
	listMemberships: vi.fn(async () => []),
	grantMembership: vi.fn(),
	revokeMembership: vi.fn(),
}));
vi.mock("../../api/users", () => ({
	resetUserPassword: vi.fn(),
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

async function openMenu() {
	fireEvent.click(await screen.findByRole("button", { name: "Member actions" }));
}

describe("UserDetailPage - sessions and password in the actions menu", () => {
	afterEach(() => vi.restoreAllMocks());

	it("has neither the Password card nor the Sessions card on the page body", async () => {
		signedInWith(["MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE"]);
		renderUser();
		await screen.findByRole("button", { name: "Member actions" });
		expect(screen.queryByRole("heading", { name: "Password" })).not.toBeInTheDocument();
		expect(screen.queryByText("Sessions & sign-ins")).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Reset password" })).not.toBeInTheDocument();
	});

	it("does not fetch sessions until the dialog is opened", async () => {
		signedInWith(["MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE"]);
		renderUser();
		await openMenu();
		expect(sessionsApi.listUserSessions).not.toHaveBeenCalled();
		fireEvent.click(await screen.findByRole("menuitem", { name: "Sessions & sign-ins" }));
		await waitFor(() => expect(sessionsApi.listUserSessions).toHaveBeenCalledWith(6));
	});

	it("shows sessions read-only for a view-only user, whose menu offers only Sessions & sign-ins", async () => {
		signedInWith(["MEMBERSHIP_VIEW"]);
		renderUser();
		await openMenu();
		expect(screen.getAllByRole("menuitem")).toHaveLength(1);
		expect(screen.queryByRole("menuitem", { name: "Reset password" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: "Sessions & sign-ins" }));
		expect(await screen.findByText("Chrome")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Sign out everywhere" })).not.toBeInTheDocument();
	});

	it("offers Revoke and Sign out everywhere with MEMBERSHIP_MANAGE", async () => {
		signedInWith(["MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE"]);
		renderUser();
		await openMenu();
		fireEvent.click(await screen.findByRole("menuitem", { name: "Sessions & sign-ins" }));
		expect(await screen.findByRole("button", { name: "Revoke" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Sign out everywhere" })).toBeInTheDocument();
	});

	it("offers Reset password on someone else's login", async () => {
		signedInWith(["MEMBERSHIP_MANAGE"]);
		renderUser();
		await openMenu();
		expect(await screen.findByRole("menuitem", { name: "Reset password" })).toBeInTheDocument();
	});

	it("does not offer Reset password on your own login", async () => {
		signedInWith(["MEMBERSHIP_MANAGE"]);
		render(
			<MemoryRouter initialEntries={["/settings/members/99"]}>
				<Routes>
					<Route path="/settings/members/:userId" element={<UserDetailPage />} />
				</Routes>
			</MemoryRouter>,
		);
		await openMenu();
		expect(await screen.findByRole("menuitem", { name: "Edit login details" })).toBeInTheDocument();
		expect(screen.queryByRole("menuitem", { name: "Reset password" })).not.toBeInTheDocument();
	});
});
