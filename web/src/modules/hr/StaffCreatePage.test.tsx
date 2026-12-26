import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { createPerson, getPerson } from "../../api/persons";
import { createStaffProfile } from "../../api/staffProfiles";
import { listMemberships } from "../../api/memberships";
import { StaffCreatePage } from "./StaffCreatePage";

vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/departments", () => ({ listDepartments: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/designations", () => ({
	listDesignations: vi.fn().mockResolvedValue([{ id: 7, name: "Teacher" }]),
}));
vi.mock("../../api/roles", () => ({
	listRoles: vi.fn().mockResolvedValue([{ id: 3, name: "Teacher role", status: "ACTIVE", permissionCodes: [] }]),
}));
vi.mock("../../api/memberships", () => ({ listMemberships: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/persons", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/persons")>()),
	createPerson: vi.fn(),
	getPerson: vi.fn(),
}));
vi.mock("../../api/staffProfiles", () => ({
	listStaffProfiles: vi.fn().mockResolvedValue([]),
	createStaffProfile: vi.fn(),
}));

const PERSON = { id: 42, firstName: "Asha", lastName: "Nair", gender: "Female", email: "asha@x.test", phone: null, address: null };
const PROFILE_BASE = { id: 99, personId: 42, invite: null };

function grantAll() {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: () => true,
		hasPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderPage(url = "/hr/staff/new") {
	return render(
		<MemoryRouter initialEntries={[url]}>
			<StaffCreatePage />
		</MemoryRouter>,
	);
}

async function pickOption(label: RegExp | string, option: string) {
	fireEvent.mouseDown(screen.getByLabelText(label));
	fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function fillStaffDetails({ withPerson = true } = {}) {
	if (withPerson) {
		fireEvent.change(screen.getByLabelText(/First name/), { target: { value: "Asha" } });
		fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: "Nair" } });
		await pickOption(/Gender/, "Female");
	}
	fireEvent.change(screen.getByLabelText(/Staff ID/), { target: { value: "EMP-1" } });
	fireEvent.change(screen.getByLabelText(/Joining date/), { target: { value: "2026-06-01" } });
	await pickOption(/Designation/, "Teacher");
}

async function enableLogin() {
	fireEvent.click(screen.getByRole("switch", { name: "Give login access" }));
	fireEvent.change(await screen.findByLabelText(/Login email/), { target: { value: "asha@school.test" } });
	await pickOption(/^Role/, "Teacher role");
}

beforeEach(() => {
	vi.restoreAllMocks();
	vi.mocked(createPerson).mockReset().mockResolvedValue(PERSON as never);
	vi.mocked(getPerson).mockReset().mockResolvedValue(PERSON as never);
	vi.mocked(createStaffProfile).mockReset();
	vi.mocked(listMemberships).mockReset().mockResolvedValue([]);
	grantAll();
});

describe("StaffCreatePage", () => {
	it("creates a person and a staff profile with no login block when login access is off", async () => {
		vi.mocked(createStaffProfile).mockResolvedValue({ ...PROFILE_BASE, access: null } as never);
		renderPage();
		await fillStaffDetails();
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		await waitFor(() => expect(createStaffProfile).toHaveBeenCalledTimes(1));
		expect(createPerson).toHaveBeenCalledTimes(1);
		const request = vi.mocked(createStaffProfile).mock.calls[0][0];
		expect(request.access).toBeNull();
		expect(request).not.toHaveProperty("memberId");
		expect(request).not.toHaveProperty("joiningDate");
	});

	it("sends an access block without a password for the invite choice and says the invite was emailed", async () => {
		vi.mocked(createStaffProfile).mockResolvedValue({
			...PROFILE_BASE,
			invite: { userId: 1, inviteId: 2, claimToken: "tok", expiresAt: "2027-01-01T00:00:00Z", emailSent: true },
		} as never);
		renderPage();
		await fillStaffDetails();
		await enableLogin();
		fireEvent.click(screen.getByLabelText("Email an invite (they set their own password)"));
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		await waitFor(() => expect(createStaffProfile).toHaveBeenCalledTimes(1));
		expect(vi.mocked(createStaffProfile).mock.calls[0][0].access).toEqual({
			email: "asha@school.test",
			roleId: 3,
			phone: null,
			password: null,
		});
		expect(await screen.findByText("Invite emailed to asha@school.test")).toBeInTheDocument();
	});

	it("defaults to a pre-filled temporary password, sends it and shows it once more with a Copy button", async () => {
		vi.mocked(createStaffProfile).mockResolvedValue({ ...PROFILE_BASE, access: { hasAccess: true, status: "ACTIVE" } } as never);
		renderPage();
		await fillStaffDetails();
		await enableLogin();
		expect(screen.getByLabelText("Set a temporary password")).toBeChecked();
		expect(screen.queryByLabelText(/Confirm password/)).not.toBeInTheDocument();
		const field = screen.getByLabelText(/^Temporary password/) as HTMLInputElement;
		expect(field.type).toBe("text");
		expect(field.value).toHaveLength(12);
		const generated = field.value;
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		await waitFor(() => expect(createStaffProfile).toHaveBeenCalledTimes(1));
		expect(vi.mocked(createStaffProfile).mock.calls[0][0].access).toMatchObject({ roleId: 3, password: generated });
		expect(await screen.findByText(/Login is active/)).toBeInTheDocument();
		expect(screen.getByTestId("issued-temporary-password")).toHaveTextContent(generated);
		expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
		expect(screen.getByText(/they'll set their own password on first sign-in/)).toBeInTheDocument();
	});

	it("regenerates the temporary password", async () => {
		renderPage();
		await fillStaffDetails();
		await enableLogin();
		const field = screen.getByLabelText(/^Temporary password/) as HTMLInputElement;
		const before = field.value;
		fireEvent.click(screen.getByRole("button", { name: "Regenerate password" }));
		expect(field.value).not.toBe(before);
		expect(field.value).toHaveLength(12);
	});

	it("rejects a too-short password with a clear message before calling the server", async () => {
		renderPage();
		await fillStaffDetails();
		await enableLogin();
		fireEvent.change(screen.getByLabelText(/^Temporary password/), { target: { value: "short" } });
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		expect(await screen.findByText("The password must be between 8 and 72 characters")).toBeInTheDocument();
		expect(createPerson).not.toHaveBeenCalled();
		expect(createStaffProfile).not.toHaveBeenCalled();
	});

	it("shows the backend error string in an alert", async () => {
		vi.mocked(createStaffProfile).mockRejectedValue(new ApiError(409, "A login with the email asha@school.test already exists"));
		renderPage();
		await fillStaffDetails();
		await enableLogin();
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		expect(await screen.findByRole("alert")).toHaveTextContent("A login with the email asha@school.test already exists");
	});

	it("with a non-numeric ?personId shows an error and disables submit", async () => {
		grantAll();
		renderPage("/hr/staff/new?personId=abc");

		expect(await screen.findByText("This link points to an unknown person.")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add staff" })).toBeDisabled();
		expect(getPerson).not.toHaveBeenCalled();
	});

	it("with a numeric ?personId that fails to load disables submit", async () => {
		grantAll();
		vi.mocked(getPerson).mockRejectedValue(new ApiError(404, "Person not found"));
		renderPage("/hr/staff/new?personId=42");

		expect(await screen.findByText("Person not found")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add staff" })).toBeDisabled();
	});

	it("with ?personId prefills and locks the name, sends personId and creates no new person", async () => {
		vi.mocked(createStaffProfile).mockResolvedValue({ ...PROFILE_BASE, access: null } as never);
		renderPage("/hr/staff/new?personId=42");
		await waitFor(() => expect(screen.getByLabelText(/First name/)).toHaveValue("Asha"));
		expect(screen.getByLabelText(/First name/)).toBeDisabled();
		await fillStaffDetails({ withPerson: false });
		fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

		await waitFor(() => expect(createStaffProfile).toHaveBeenCalledTimes(1));
		expect(getPerson).toHaveBeenCalledWith(42);
		expect(createPerson).not.toHaveBeenCalled();
		expect(vi.mocked(createStaffProfile).mock.calls[0][0].personId).toBe(42);
	});

	it("with ?personId for someone who already has a login hides the login toggle and says why", async () => {
		vi.mocked(listMemberships).mockResolvedValue([{ personId: 42, status: "ACTIVE" }] as never);
		renderPage("/hr/staff/new?personId=42");
		expect(await screen.findByText("This person already has a login.")).toBeInTheDocument();
		expect(screen.queryByRole("switch", { name: "Give login access" })).not.toBeInTheDocument();
	});
});
