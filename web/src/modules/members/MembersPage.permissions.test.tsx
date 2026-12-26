import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/users", () => ({ changeUserStatus: vi.fn(), resendInvite: vi.fn() }));
vi.mock("../../api/memberships", () => ({ listMemberships: vi.fn(async () => []), revokeMembership: vi.fn() }));
vi.mock("../../api/roles", () => ({ listRoles: vi.fn(async () => []) }));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn(async () => []) }));
vi.mock("../../api/staffProfiles", () => ({ listStaffProfiles: vi.fn(async () => []) }));

import { MembersPage } from "./MembersPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/members"]}>
			<Routes>
				<Route path="/members" element={<MembersPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

afterEach(() => vi.restoreAllMocks());

describe("MembersPage permissions", () => {
	it("offers no login-creation buttons, even to a MEMBERSHIP_MANAGE + HR holder", async () => {
		grant("MEMBERSHIP_VIEW", "MEMBERSHIP_MANAGE", "HR_VIEW", "HR_STAFF_MANAGE");
		renderPage();

		await screen.findByText("No members match these filters.");
		expect(screen.queryByText(/Logins are created from HR/)).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "How are logins created?" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add non-staff login" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Give access to staff member" })).not.toBeInTheDocument();
	});
});
