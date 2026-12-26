import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { createRole, listRoles, updateRolePermissions } from "../../api/roles";
import { RoleEditorPage } from "./RoleEditorPage";

vi.mock("../../api/roles", () => ({ listRoles: vi.fn(), createRole: vi.fn(), updateRolePermissions: vi.fn() }));
vi.mock("../../api/permissions", () => ({
	listPermissions: vi.fn(async () => [
		{ code: "STUDENT_VIEW", description: "View students", module: "student" },
		{ code: "STUDENT_EDIT", description: "Edit students", module: "student" },
		{ code: "FEE_VIEW", description: "View fees", module: "fees" },
	]),
}));

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
		profile: { roleNames: ["Owner"] },
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderAt(path: string) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/settings/roles" element={<div>Roles list</div>} />
				<Route path="/settings/roles/new" element={<RoleEditorPage />} />
				<Route path="/settings/roles/:roleId/permissions" element={<RoleEditorPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	grant("ROLE_MANAGE");
	vi.mocked(listRoles).mockResolvedValue([
		{ id: 5, name: "Teacher", description: "", systemDefault: false, portal: false, status: "ACTIVE", permissionCodes: ["STUDENT_VIEW"] },
	]);
});
afterEach(() => vi.clearAllMocks());

describe("RoleEditorPage - edit permissions", () => {
	it("loads the checked permissions and saves then returns to the roles list", async () => {
		vi.mocked(updateRolePermissions).mockResolvedValue({} as never);
		renderAt("/settings/roles/5/permissions");
		expect(await screen.findByText("Edit permissions — Teacher")).toBeTruthy();
		// The module holding a checked permission is auto-expanded.
		const viewBox = (await screen.findByRole("checkbox", { name: /^STUDENT_VIEW —/ })) as HTMLInputElement;
		expect(viewBox.checked).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Expand all" }));
		fireEvent.click(await screen.findByRole("checkbox", { name: /^FEE_VIEW —/ }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateRolePermissions).toHaveBeenCalledWith(5, ["STUDENT_VIEW", "FEE_VIEW"]));
		expect(await screen.findByText("Roles list")).toBeTruthy();
	});

	it("puts the title, search and menu in the same card as the permissions", async () => {
		renderAt("/settings/roles/5/permissions");
		const title = await screen.findByRole("heading", { name: "Edit permissions — Teacher" });
		const card = title.closest(".MuiPaper-root") as HTMLElement;
		expect(card).not.toBeNull();
		expect(within(card).getByRole("textbox", { name: "Search permissions" })).toBeTruthy();
		expect(within(card).getByRole("button", { name: "More options" })).toBeTruthy();
		expect(within(card).getByRole("checkbox", { name: /^STUDENT_VIEW —/ })).toBeTruthy();
	});

	it("search narrows the list, auto-expands matches and shows an empty state", async () => {
		renderAt("/settings/roles/5/permissions");
		const search = await screen.findByRole("textbox", { name: "Search permissions" });
		fireEvent.change(search, { target: { value: "zzz" } });
		expect(screen.getByText("No permissions match")).toBeTruthy();
		fireEvent.change(search, { target: { value: "FEES" } });
		expect(screen.getByRole("checkbox", { name: /^FEE_VIEW —/ })).toBeTruthy();
		expect(screen.queryByRole("checkbox", { name: /^STUDENT_VIEW —/ })).toBeNull();
		fireEvent.change(search, { target: { value: "edit students" } });
		expect(screen.getByRole("checkbox", { name: /^STUDENT_EDIT —/ })).toBeTruthy();
		expect(screen.queryByRole("checkbox", { name: /^STUDENT_VIEW —/ })).toBeNull();
	});

	it("module filter and show-only-selected narrow the list without changing what is saved", async () => {
		vi.mocked(updateRolePermissions).mockResolvedValue({} as never);
		renderAt("/settings/roles/5/permissions");
		await screen.findByRole("checkbox", { name: /^STUDENT_VIEW —/ });
		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "fees" }));
		expect(screen.queryByRole("checkbox", { name: /^STUDENT_VIEW —/ })).toBeNull();
		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "All modules" }));
		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Show only selected" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Expand all" }));
		expect(screen.getByRole("checkbox", { name: /^STUDENT_VIEW —/ })).toBeTruthy();
		expect(screen.queryByRole("checkbox", { name: /^FEE_VIEW —/ })).toBeNull();
		expect(screen.queryByRole("checkbox", { name: /^STUDENT_EDIT —/ })).toBeNull();
		// Hide the selected permission with a module filter: it must still be saved.
		fireEvent.click(screen.getByRole("button", { name: "More options" }));
		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "fees" }));
		expect(screen.getByText("No permissions match")).toBeTruthy();
		fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateRolePermissions).toHaveBeenCalledWith(5, ["STUDENT_VIEW"]));
	});

	it("shows the backend error and stays on the page", async () => {
		vi.mocked(updateRolePermissions).mockRejectedValue(new ApiError(400, "Cannot remove that permission"));
		renderAt("/settings/roles/5/permissions");
		fireEvent.click(await screen.findByRole("button", { name: "Save" }));
		expect(await screen.findByText("Cannot remove that permission")).toBeTruthy();
		expect(screen.queryByText("Roles list")).toBeNull();
	});

	it("shows a clear error for an unknown role", async () => {
		renderAt("/settings/roles/999/permissions");
		expect(await screen.findByText(/Role not found/)).toBeTruthy();
	});
});

describe("RoleEditorPage - add role", () => {
	it("requires a name", async () => {
		renderAt("/settings/roles/new");
		fireEvent.click(await screen.findByRole("button", { name: "Add" }));
		expect(await screen.findByText("Role name is required")).toBeTruthy();
		expect(createRole).not.toHaveBeenCalled();
	});

	it("creates the role and returns to the roles list", async () => {
		vi.mocked(createRole).mockResolvedValue({} as never);
		renderAt("/settings/roles/new");
		fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Clerk" } });
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() => expect(createRole).toHaveBeenCalledWith({ name: "Clerk", description: "", permissionCodes: [], portal: false }));
		expect(await screen.findByText("Roles list")).toBeTruthy();
	});
});
