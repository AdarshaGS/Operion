import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

const PROFILE = {
	id: 3,
	personId: 7,
	address: null,
	campusId: null,
	employeeCode: "EMP-1",
	designationId: 1,
	designationName: "Teacher",
	departmentId: null,
	departmentName: null,
	reportingManagerId: null,
	dateOfJoining: "2020-06-01",
	employmentType: "PERMANENT",
	status: "ACTIVE",
	invite: null,
};

vi.mock("../../api/staffProfiles", () => ({
	getStaffProfile: vi.fn(),
	listStaffProfiles: vi.fn().mockResolvedValue([]),
	listStaffDocuments: vi.fn().mockResolvedValue([]),
	listStaffAssignments: vi.fn().mockResolvedValue([]),
	listStaffExits: vi.fn().mockResolvedValue([]),
	getStaffBankDetails: vi.fn().mockResolvedValue(null),
	addStaffDocument: vi.fn(),
	changeStaffStatus: vi.fn(),
	giveStaffAccess: vi.fn(),
	recordStaffExit: vi.fn(),
	transferStaff: vi.fn(),
	upsertStaffBankDetails: vi.fn(),
	verifyStaffDocument: vi.fn(),
}));
vi.mock("../../api/persons", () => ({
	GENDER_OPTIONS: ["Male", "Female", "Other"],
	updatePerson: vi.fn(),
	listPersons: vi.fn().mockResolvedValue([]),
	getPerson: vi.fn().mockResolvedValue({ id: 7, firstName: "Ravi", lastName: "Menon", email: null, phone: null, status: "ACTIVE" }),
}));
vi.mock("../../api/academicYears", () => ({ listAcademicYears: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/departments", () => ({ listDepartments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/designations", () => ({ listDesignations: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/leaveBalances", () => ({ allocateLeaveBalance: vi.fn(), getLeaveBalance: vi.fn(), getStaffLeaveBalances: vi.fn().mockResolvedValue({ academicYearId: 1, leaveTypes: [], staff: [] }) }));
vi.mock("../../api/leaveRequests", () => ({
	approveLeaveRequest: vi.fn(),
	cancelLeaveRequest: vi.fn(),
	listLeaveRequests: vi.fn().mockResolvedValue([]),
	raiseLeaveRequest: vi.fn(),
	rejectLeaveRequest: vi.fn(),
}));
vi.mock("../../api/leaveTypes", () => ({ listLeaveTypes: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/memberships", () => ({ grantMembership: vi.fn(), listMemberships: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/roles", () => ({ listRoles: vi.fn().mockResolvedValue([{ id: 5, name: "Teacher role", status: "ACTIVE" }]) }));
vi.mock("../../api/users", () => ({ createUser: vi.fn() }));
// Embedded panels fetch their own data and have nothing to do with the access card.
vi.mock("../academics/TeacherTimetablePanel", () => ({ TeacherTimetablePanel: () => null }));
vi.mock("../academics/TeacherUnavailabilityPanel", () => ({ TeacherUnavailabilityPanel: () => null }));
vi.mock("../payroll/SalaryStructurePanel", () => ({ SalaryStructurePanel: () => null }));
vi.mock("../library/BorrowerLoanHistoryPanel", () => ({ BorrowerLoanHistoryPanel: () => null }));
vi.mock("./LeaveCoverPanel", () => ({ LeaveCoverPanel: () => null }));
vi.mock("../../components/LeaveDaysHint", () => ({ LeaveDaysHint: () => null }));
vi.mock("../../components/StaffInviteDialog", () => ({ StaffInviteDialog: () => null }));

import { ApiError } from "../../api/client";
import { getStaffBankDetails, getStaffProfile, giveStaffAccess, upsertStaffBankDetails } from "../../api/staffProfiles";
import { StaffDetailPage } from "./StaffDetailPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
		hasPermission: (code: string) => codes.includes(code),
		isModuleEnabled: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function LocationProbe() {
	return <div data-testid="search">{useLocation().search}</div>;
}

function renderPage(url = "/hr/staff/3") {
	return render(
		<MemoryRouter initialEntries={[url]}>
			<Routes>
				<Route path="/hr/staff/:staffProfileId" element={<><StaffDetailPage /><LocationProbe /></>} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("StaffDetailPage login access card (StaffProfileResponse.access)", () => {
	it("hides the card, and does not crash, when access is null (caller lacks MEMBERSHIP_VIEW/MANAGE)", async () => {
		grant("HR_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });

		renderPage();

		await waitFor(() => expect(screen.getAllByText(/EMP-1/).length).toBeGreaterThan(0));
		expect(screen.queryByText("Login access")).not.toBeInTheDocument();
		expect(screen.queryByText(/No login - this person cannot sign in/)).not.toBeInTheDocument();
	});

	it("shows the card when the access summary is present", async () => {
		grant("HR_VIEW", "MEMBERSHIP_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({
			...PROFILE,
			access: { hasAccess: true, membershipId: 9, roleName: "Teacher role", status: "ACTIVE" },
		});

		renderPage();

		expect(await screen.findByText("Login access")).toBeInTheDocument();
		expect(screen.getByText("Signs in as Teacher role")).toBeInTheDocument();
	});
});

describe("StaffDetailPage header status mark", () => {
	it("shows a green tick beside the name only for an ACTIVE profile", async () => {
		grant("HR_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });
		const { unmount } = renderPage();
		expect(await screen.findByRole("img", { name: "Active" })).toBeInTheDocument();
		unmount();

		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, status: "RESIGNED", access: null });
		renderPage();
		await waitFor(() => expect(screen.getAllByText(/EMP-1/).length).toBeGreaterThan(0));
		expect(screen.queryByRole("img", { name: "Active" })).not.toBeInTheDocument();
	});
});

describe("StaffDetailPage give login access", () => {
	const NO_LOGIN = { ...PROFILE, access: { hasAccess: false, membershipId: null, roleName: null, status: null } };

	async function openDialog() {
		grant("HR_VIEW", "HR_STAFF_MANAGE", "MEMBERSHIP_MANAGE");
		vi.mocked(getStaffProfile).mockResolvedValue(NO_LOGIN);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Give login access" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText(/login email/i), { target: { value: "ravi@school.test" } });
		fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /^role/i }));
		fireEvent.click(await screen.findByRole("option", { name: "Teacher role" }));
		return { dialog };
	}

	it("invite path calls giveStaffAccess without a password", async () => {
		vi.mocked(giveStaffAccess).mockResolvedValue({ ...NO_LOGIN, invite: null });
		const { dialog } = await openDialog();
		fireEvent.click(within(dialog).getByLabelText(/email an invite/i));
		fireEvent.click(within(dialog).getByRole("button", { name: "Send invite" }));
		await waitFor(() => expect(giveStaffAccess).toHaveBeenCalledTimes(1));
		const body = vi.mocked(giveStaffAccess).mock.calls[0][1];
		expect(body).toMatchObject({ email: "ravi@school.test", roleId: 5 });
		expect(body.password).toBeUndefined();
	});

	it("defaults to a pre-filled temporary password, sends it and shows it with a Copy button", async () => {
		vi.mocked(giveStaffAccess).mockResolvedValue({ ...NO_LOGIN, invite: null });
		const { dialog } = await openDialog();
		expect(within(dialog).getByLabelText(/set a temporary password/i)).toBeChecked();
		expect(within(dialog).queryByLabelText(/confirm password/i)).not.toBeInTheDocument();
		const generated = (within(dialog).getByLabelText(/^temporary password/i) as HTMLInputElement).value;
		expect(generated).toHaveLength(12);
		fireEvent.click(within(dialog).getByRole("button", { name: "Give access" }));
		await waitFor(() => expect(giveStaffAccess).toHaveBeenCalledTimes(1));
		expect(vi.mocked(giveStaffAccess).mock.calls[0][1]).toMatchObject({ password: generated });
		expect(await screen.findByText(/Login is active/)).toBeInTheDocument();
		expect(screen.getByTestId("issued-temporary-password")).toHaveTextContent(generated);
		expect(screen.getByRole("button", { name: "Copy", hidden: true })).toBeInTheDocument();
	});

	it("blocks submit when the temporary password is too short", async () => {
		const { dialog } = await openDialog();
		fireEvent.change(within(dialog).getByLabelText(/^temporary password/i), { target: { value: "short" } });
		expect(within(dialog).getByRole("button", { name: "Give access" })).toBeDisabled();
		expect(giveStaffAccess).not.toHaveBeenCalled();
	});

	it("shows the backend error in the dialog", async () => {
		vi.mocked(giveStaffAccess).mockRejectedValue(new ApiError(409, "Email already in use"));
		const { dialog } = await openDialog();
		fireEvent.click(within(dialog).getByRole("button", { name: "Give access" }));
		expect(await within(dialog).findByText(/Email already in use/)).toBeInTheDocument();
	});
});

const BANK = {
	id: 1,
	staffProfileId: 3,
	bankAccountHolderName: "Ravi Menon",
	bankAccountNumber: "123456789012",
	bankName: "State Bank",
	bankBranchCode: "SB001",
	taxIdentifier: "ABCDE1234F",
};

describe("StaffDetailPage tabs and read-only view", () => {
	it("opens on Overview, read-only, with no bank textboxes and no word Edit buttons", async () => {
		grant("HR_VIEW", "HR_PAYROLL_VIEW", "HR_STAFF_MANAGE");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });
		renderPage();
		expect(await screen.findByText("Personal details")).toBeInTheDocument();
		expect(screen.getByText("Job details")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit personal details" })).toBeInTheDocument();
	});

	it("switching tabs updates the URL", async () => {
		grant("HR_VIEW", "HR_PAYROLL_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });
		renderPage();
		fireEvent.click(await screen.findByRole("tab", { name: "Leave" }));
		expect(screen.getByTestId("search")).toHaveTextContent("?tab=leave");
		expect(await screen.findByText("Leave requests")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "History" }));
		expect(screen.getByTestId("search")).toHaveTextContent("?tab=history");
	});

	it("hides the Bank & tax tab without HR_PAYROLL_VIEW", async () => {
		grant("HR_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });
		renderPage("/hr/staff/3?tab=bank");
		expect(await screen.findByText("Personal details")).toBeInTheDocument();
		expect(screen.queryByRole("tab", { name: "Bank & tax" })).not.toBeInTheDocument();
	});

	it("does not offer Give login access in the menu when the person already has a login", async () => {
		grant("HR_VIEW", "HR_STAFF_MANAGE", "MEMBERSHIP_MANAGE");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: { hasAccess: true, membershipId: 9, roleName: "Teacher role", status: "ACTIVE" } });
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
		expect(await screen.findByRole("menuitem", { name: "Transfer" })).toBeInTheDocument();
		expect(screen.queryByRole("menuitem", { name: "Give login access" })).not.toBeInTheDocument();
	});
});

describe("StaffDetailPage bank & tax tab", () => {
	async function openBank() {
		grant("HR_VIEW", "HR_PAYROLL_VIEW");
		vi.mocked(getStaffProfile).mockResolvedValue({ ...PROFILE, access: null });
		vi.mocked(getStaffBankDetails).mockResolvedValue(BANK);
		renderPage("/hr/staff/3?tab=bank");
		return screen.findByText("••••••••9012");
	}

	it("shows the account number masked to the last 4 and no textboxes", async () => {
		await openBank();
		expect(screen.queryByText("123456789012")).not.toBeInTheDocument();
		expect(screen.getByText("State Bank")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("pencil opens the form and Cancel restores the view", async () => {
		await openBank();
		fireEvent.click(screen.getByRole("button", { name: "Edit bank & tax details" }));
		fireEvent.change(screen.getByLabelText("Bank name"), { target: { value: "Other" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		expect(screen.getByText("State Bank")).toBeInTheDocument();
		expect(upsertStaffBankDetails).not.toHaveBeenCalled();
	});

	it("Save calls the API and returns to the view with a success message", async () => {
		await openBank();
		vi.mocked(upsertStaffBankDetails).mockResolvedValue({ ...BANK, bankName: "New Bank" });
		fireEvent.click(screen.getByRole("button", { name: "Edit bank & tax details" }));
		fireEvent.change(screen.getByLabelText("Bank name"), { target: { value: "New Bank" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(upsertStaffBankDetails).toHaveBeenCalledTimes(1));
		expect(vi.mocked(upsertStaffBankDetails).mock.calls[0][1]).toMatchObject({ bankName: "New Bank", bankAccountNumber: "123456789012" });
		expect(await screen.findByText("Bank details saved.")).toBeInTheDocument();
		expect(screen.getByText("New Bank")).toBeInTheDocument();
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
	});

	it("keeps the form open and shows the error when saving fails", async () => {
		await openBank();
		vi.mocked(upsertStaffBankDetails).mockRejectedValue(new ApiError(400, "Invalid IFSC"));
		fireEvent.click(screen.getByRole("button", { name: "Edit bank & tax details" }));
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Invalid IFSC")).toBeInTheDocument();
		expect(screen.getByLabelText("Bank name")).toBeInTheDocument();
	});
});
