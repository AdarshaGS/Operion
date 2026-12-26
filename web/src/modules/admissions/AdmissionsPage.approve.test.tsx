import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/admissions", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/admissions")>()),
	getAdmissionStatusCounts: vi.fn(),
	listAdmissionApplicants: vi.fn(),
}));
vi.mock("../../api/applicants", () => ({ convertApplicant: vi.fn(), inquireApplicant: vi.fn() }));
vi.mock("../../api/academicYears", () => ({ listAcademicYears: vi.fn() }));
vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn() }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn() }));
vi.mock("../../utils/useSchoolClassLabel", () => ({
	useSchoolClassLabel: () => (c: { id: number }) => `Class ${c.id}`,
}));
vi.mock("../students/AdmissionFeePreview", () => ({ AdmissionFeePreview: () => null }));

import { listAcademicYears } from "../../api/academicYears";
import { getAdmissionStatusCounts, listAdmissionApplicants } from "../../api/admissions";
import { convertApplicant } from "../../api/applicants";
import { listSchoolClasses } from "../../api/schoolClasses";
import { listSections } from "../../api/sections";
import { AdmissionsPage } from "./AdmissionsPage";

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: () => true,
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(getAdmissionStatusCounts).mockResolvedValue({ ALL: 1, ENQUIRY: 1, APPLICATION: 0, ASSESSMENT: 0, OFFERED: 0, WAITLISTED: 0, CONVERTED: 0, REJECTED: 0, WITHDRAWN: 0 });
	vi.mocked(listAdmissionApplicants).mockResolvedValue({
		content: [
			{
				id: 7,
				personName: "Meera Nair",
				dateOfBirth: null,
				desiredGrade: { id: 5, name: "Grade 5" },
				guardianName: null,
				guardianPhone: null,
				guardianEmail: null,
				status: "OFFERED",
				inquiryDate: "2026-02-01",
				rejectionReason: null,
				verifiedAt: "2026-02-10T10:00:00Z",
			},
		],
		page: 0,
		size: 20,
		totalElements: 1,
		totalPages: 1,
	} as Awaited<ReturnType<typeof listAdmissionApplicants>>);
	vi.mocked(listAcademicYears).mockResolvedValue([
		{ id: 3, name: "2026-27", startDate: "2026-06-01", endDate: "2027-04-30", current: true, status: "ACTIVE" },
	]);
	vi.mocked(listSchoolClasses).mockResolvedValue([
		{ id: 11, academicYearId: 3, campusId: 1, campusName: "Main", gradeLevelId: 4, displayName: null, status: "ACTIVE" },
		{ id: 12, academicYearId: 3, campusId: 1, campusName: "Main", gradeLevelId: 5, displayName: null, status: "ACTIVE" },
	]);
	vi.mocked(listSections).mockResolvedValue([{ id: 21, schoolClassId: 12, name: "A", capacity: null, room: null, status: "ACTIVE" }]);
	vi.mocked(convertApplicant).mockResolvedValue({
		id: 99,
		enrollment: { id: 1, academicYearId: 3, sectionId: 21 },
		feesApplied: ["Tuition", "Admission"],
	} as unknown as Awaited<ReturnType<typeof convertApplicant>>);
});

async function openApprove() {
	render(
		<MemoryRouter>
			<AdmissionsPage />
		</MemoryRouter>,
	);
	fireEvent.click(await screen.findByRole("button", { name: /^admit$/i }));
	return await screen.findByRole("dialog");
}

function mockRow(status: string, verifiedAt: string | null) {
	vi.mocked(listAdmissionApplicants).mockResolvedValue({
		content: [
			{ id: 7, personName: "Meera Nair", dateOfBirth: null, desiredGrade: null, guardianName: null, guardianPhone: null, guardianEmail: null, status, inquiryDate: "2026-02-01", rejectionReason: null, verifiedAt },
		],
		page: 0,
		size: 20,
		totalElements: 1,
		totalPages: 1,
	} as Awaited<ReturnType<typeof listAdmissionApplicants>>);
}

function renderPage() {
	render(
		<MemoryRouter>
			<AdmissionsPage />
		</MemoryRouter>,
	);
}

describe("AdmissionsPage stage-aware Admit", () => {
	it("hides Admit unless the applicant is Offered", async () => {
		mockRow("APPLICATION", null);
		renderPage();
		expect(await screen.findByText("Meera Nair")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^admit$/i })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: /move to/i })).toBeInTheDocument();
	});

	it("disables Admit for an unverified Offered applicant", async () => {
		mockRow("OFFERED", null);
		renderPage();
		expect(await screen.findByRole("button", { name: /^admit$/i })).toBeDisabled();
	});

	it("enables Admit for a verified Offered applicant", async () => {
		renderPage();
		expect(await screen.findByRole("button", { name: /^admit$/i })).toBeEnabled();
	});

	it("offers only the allowed next stages in Move to", async () => {
		mockRow("WAITLISTED", null);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: /move to/i }));
		const items = (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
		expect(items).toEqual(["Offered", "Rejected", "Withdrawn"]);
	});
});

describe("AdmissionsPage approve dialog", () => {
	it("shows class and section pickers, prefills the class from the desired grade, and enrols with the section", async () => {
		const dialog = await openApprove();
		await waitFor(() => expect(listSections).toHaveBeenCalledWith(12));

		fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /^section/i }));
		fireEvent.click(await screen.findByRole("option", { name: "A" }));
		fireEvent.change(within(dialog).getByLabelText(/admission date/i), { target: { value: "2026-06-10" } });
		fireEvent.click(within(dialog).getByRole("button", { name: /approve, admit and enrol/i }));

		await waitFor(() =>
			expect(convertApplicant).toHaveBeenCalledWith(7, expect.objectContaining({ academicYearId: 3, sectionId: 21 })),
		);
		expect(await screen.findByText(/Admitted and enrolled\. Fees applied: Tuition, Admission/)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /open student record/i })).toHaveAttribute("href", "/students/99");
	});

	it("without a section keeps today's behaviour and says fees apply on enrolment", async () => {
		vi.mocked(convertApplicant).mockResolvedValue({ id: 99, enrollment: null, feesApplied: [] } as unknown as Awaited<
			ReturnType<typeof convertApplicant>
		>);
		const dialog = await openApprove();
		fireEvent.change(within(dialog).getByLabelText(/admission date/i), { target: { value: "2026-06-10" } });
		fireEvent.click(within(dialog).getByRole("button", { name: /approve and admit/i }));

		await waitFor(() => expect(convertApplicant).toHaveBeenCalled());
		expect(vi.mocked(convertApplicant).mock.calls[0][1]).not.toHaveProperty("sectionId");
		expect(await screen.findByText(/fees will be applied once the student is enrolled/i)).toBeInTheDocument();
	});
});
