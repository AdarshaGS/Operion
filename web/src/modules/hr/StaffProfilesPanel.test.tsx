import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { StaffProfilesPanel } from "./StaffProfilesPanel";

function profile(id: number, code: string, access: unknown, designationName = "Teacher") {
	return { id, personId: id, employeeCode: code, designationName, departmentName: null, employmentType: "FULL_TIME", status: "ACTIVE", access };
}

vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn().mockResolvedValue([
		profile(1, "E1", { hasAccess: true, membershipId: 9, roleName: "Teacher", status: "ACTIVE" }),
		profile(2, "E2", { hasAccess: false, membershipId: 10, roleName: "Teacher", status: "INVITED" }),
		profile(3, "E3", { hasAccess: false, membershipId: null, roleName: null, status: null }, "Librarian"),
	]),
}));
vi.mock("../../api/persons", () => ({
	listPersons: vi.fn().mockResolvedValue([1, 2, 3].map((id) => ({ id, firstName: `P${id}`, lastName: "X" }))),
}));
vi.mock("../../api/memberships", () => ({ listMemberships: vi.fn().mockResolvedValue([]) }));

function PanelWithToolbar() {
	const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
	return (
		<>
			<div ref={setToolbar} />
			<StaffProfilesPanel toolbarContainer={toolbar} />
			<div data-testid="path">{useLocation().pathname}</div>
		</>
	);
}

const renderPanel = () => render(<MemoryRouter><PanelWithToolbar /></MemoryRouter>);

let canManage = true;

beforeEach(() => {
	canManage = true;
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => canManage,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
});

describe("StaffProfilesPanel Login column", () => {
	it("shows role name, Invited, or a dash as plain text", async () => {
		renderPanel();
		const rows = await screen.findAllByRole("row");
		expect(screen.getByRole("columnheader", { name: "Login" })).toBeInTheDocument();
		const cells = (code: string) => within(rows.find((r) => r.textContent?.includes(code))!).getAllByRole("cell");
		// Columns: Staff ID, Name, Designation, Employment type, Login, Status
		expect(cells("E1")[4]).toHaveTextContent("Teacher");
		expect(cells("E2")[4]).toHaveTextContent("Invited");
		expect(cells("E3")[4]).toHaveTextContent("—");
	});

	it("adds staff from the menu, with no Add button or title in the card", async () => {
		renderPanel();
		await screen.findByText("E1");
		expect(screen.queryByRole("heading", { name: "Staff" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Staff actions" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Add staff" }));
		expect(screen.getByTestId("path")).toHaveTextContent("/hr/staff/new");
	});

	it("searches by name or staff ID", async () => {
		renderPanel();
		await screen.findByText("P2 X");
		fireEvent.click(screen.getByRole("button", { name: "Search name or staff ID" }));
		const box = screen.getByRole("textbox", { name: "Search name or staff ID" });
		fireEvent.change(box, { target: { value: "p2" } });
		expect(screen.getByText("E2")).toBeInTheDocument();
		expect(screen.queryByText("E1")).not.toBeInTheDocument();
		fireEvent.change(box, { target: { value: "e3" } });
		expect(screen.getByText("P3 X")).toBeInTheDocument();
		fireEvent.change(box, { target: { value: "nobody" } });
		expect(screen.getByText("No staff match your search or filters.")).toBeInTheDocument();
	});

	it("filters by designation and clears it with Clear all", async () => {
		renderPanel();
		await screen.findByText("E1");
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		fireEvent.mouseDown(screen.getByLabelText("Designation"));
		fireEvent.click(await screen.findByRole("option", { name: "Librarian" }));
		expect(screen.getByText("E3")).toBeInTheDocument();
		expect(screen.queryByText("E1")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Clear all", hidden: true }));
		expect(screen.getByText("E1")).toBeInTheDocument();
	});

	it("hides the menu without HR_STAFF_MANAGE", async () => {
		canManage = false;
		renderPanel();
		await screen.findByText("E1");
		expect(screen.queryByRole("button", { name: "Staff actions" })).not.toBeInTheDocument();
	});
});
