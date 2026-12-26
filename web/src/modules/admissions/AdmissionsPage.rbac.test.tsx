import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/admissions", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/admissions")>()),
	getAdmissionStatusCounts: vi.fn(),
	listAdmissionApplicants: vi.fn(),
	getApplicantDocuments: vi.fn(),
	saveApplicantDocuments: vi.fn(),
	transitionApplicant: vi.fn(),
}));
vi.mock("../../api/applicants", () => ({ convertApplicant: vi.fn(), inquireApplicant: vi.fn() }));
vi.mock("../../api/persons", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/persons")>()),
	createPerson: vi.fn(),
}));

import { getAdmissionStatusCounts, getApplicantDocuments, listAdmissionApplicants } from "../../api/admissions";
import { AdmissionsPage } from "./AdmissionsPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => codes.includes(code),
		hasAnyPermission: (list: string[]) => list.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderPage() {
	return render(
		<MemoryRouter>
			<AdmissionsPage />
		</MemoryRouter>,
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getAdmissionStatusCounts).mockResolvedValue({ ALL: 1, ENQUIRY: 1, APPLICATION: 0, ASSESSMENT: 0, OFFERED: 0, WAITLISTED: 0, CONVERTED: 0, REJECTED: 0, WITHDRAWN: 0 });
	vi.mocked(listAdmissionApplicants).mockResolvedValue({
		content: [
			{
				id: 7,
				personName: "Meera Nair",
				dateOfBirth: null,
				desiredGrade: null,
				guardianName: "Ravi Nair",
				guardianPhone: null,
				guardianEmail: null,
				status: "ENQUIRY",
				inquiryDate: "2026-02-01",
				rejectionReason: null,
			},
		],
		page: 0,
		size: 20,
		totalElements: 1,
		totalPages: 1,
	} as Awaited<ReturnType<typeof listAdmissionApplicants>>);
	vi.mocked(getApplicantDocuments).mockResolvedValue([{ docType: "PHOTO", received: false }]);
});

describe("AdmissionsPage RBAC", () => {
	it("shows Add applicant and Move to with STUDENT_MANAGE", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		renderPage();

		expect(await screen.findByText("Meera Nair")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /move to/i })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Admission actions" }));
		expect(screen.getByRole("menuitem", { name: "Public form link" })).toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: "Add applicant" }));
		expect(await screen.findByRole("dialog", { name: "Add applicant" })).toBeInTheDocument();
	});

	it("hides the mutating row actions with STUDENT_VIEW only, keeping the read-only Documents button", async () => {
		grant("STUDENT_VIEW");
		renderPage();

		expect(await screen.findByText("Meera Nair")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /^documents$/i })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /move to/i })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^admit$/i })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Admission actions" }));
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Public form link"]);
	});

	it("opens the documents checklist read-only (no Save, checkboxes disabled) with STUDENT_VIEW only", async () => {
		grant("STUDENT_VIEW");
		renderPage();

		fireEvent.click(await screen.findByRole("button", { name: /^documents$/i }));
		const checkbox = await screen.findByRole("checkbox", { name: /photo/i });
		await waitFor(() => expect(getApplicantDocuments).toHaveBeenCalled());
		// Give the load a chance to finish: a still-loading checkbox is disabled for the wrong reason.
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(checkbox).toBeDisabled();
		expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
	});

	it("lets a STUDENT_MANAGE caller edit and save the documents checklist", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		renderPage();

		fireEvent.click(await screen.findByRole("button", { name: /^documents$/i }));
		const checkbox = await screen.findByRole("checkbox", { name: /photo/i });
		await waitFor(() => expect(checkbox).toBeEnabled());
		expect(screen.getByRole("button", { name: /^save$/i })).toBeInTheDocument();
	});
});
