import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/admissions", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/admissions")>()),
	getApplicantHistory: vi.fn(),
	listApplicantFollowUps: vi.fn(),
	logApplicantFollowUp: vi.fn(),
	listApplicantDocumentFiles: vi.fn(),
	getApplicantAssessment: vi.fn(),
	saveApplicantAssessment: vi.fn(),
	recordApplicantAdmissionFee: vi.fn(),
	updateApplicantGuardianContact: vi.fn(),
	getApplicantVerification: vi.fn(),
	verifyApplicant: vi.fn(),
}));

import { ApiError } from "../../api/client";
import {
	getApplicantAssessment,
	getApplicantHistory,
	getApplicantVerification,
	listApplicantDocumentFiles,
	listApplicantFollowUps,
	recordApplicantAdmissionFee,
	updateApplicantGuardianContact,
	type AdmissionApplicantResponse,
} from "../../api/admissions";
import { ApplicantDetailDrawer } from "./ApplicantDetailDrawer";

const applicant: AdmissionApplicantResponse = {
	id: 7,
	personName: "Meera Nair",
	dateOfBirth: "2018-04-02",
	desiredGrade: { id: 5, name: "Grade 5" },
	guardianName: "Ravi Nair",
	guardianPhone: "9999900000",
	guardianEmail: null,
	status: "OFFERED",
	inquiryDate: "2026-02-01",
	rejectionReason: null,
};

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (c: string) => codes.includes(c),
		hasAnyPermission: (l: string[]) => l.some((c) => codes.includes(c)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function openTab(name: RegExp) {
	fireEvent.click(screen.getByRole("tab", { name }));
}

beforeEach(() => {
	vi.clearAllMocks();
	grant("STUDENT_VIEW", "STUDENT_MANAGE", "ADMISSION_VERIFY", "STUDENT_DOCUMENT_MANAGE");
	vi.mocked(getApplicantHistory).mockResolvedValue([]);
	vi.mocked(listApplicantFollowUps).mockResolvedValue([]);
	vi.mocked(listApplicantDocumentFiles).mockResolvedValue([]);
	vi.mocked(getApplicantAssessment).mockRejectedValue(new ApiError(404, "No assessment"));
	vi.mocked(getApplicantVerification).mockResolvedValue({
		verified: false,
		verifiedAt: null,
		verifiedByUserId: null,
		notes: null,
		allPassed: false,
		items: [
			{ code: "NAME", label: "Applicant name", passed: true, detail: null },
			{ code: "ASSESSMENT", label: "Entrance assessment passed", passed: false, detail: null },
		],
	});
});

function renderDrawer() {
	return render(<ApplicantDetailDrawer applicant={applicant} onClose={() => {}} onChanged={() => {}} />);
}

describe("ApplicantDetailDrawer", () => {
	it("renders every tab and the overview details", () => {
		renderDrawer();
		for (const name of ["Overview", "History", "Follow-ups", "Documents", "Assessment", "Admission fee", "Verify"]) {
			expect(screen.getByRole("tab", { name })).toBeInTheDocument();
		}
		expect(screen.getByText("Ravi Nair")).toBeInTheDocument();
		expect(screen.getByText("Grade 5")).toBeInTheDocument();
	});

	it("keeps Verify disabled while a checklist item fails", async () => {
		renderDrawer();
		openTab(/^verify$/i);
		expect(await screen.findByText("Entrance assessment passed")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /verify record/i })).toBeDisabled();
	});

	it("enables Verify when every item passes and the user has ADMISSION_VERIFY", async () => {
		vi.mocked(getApplicantVerification).mockResolvedValue({ verified: false, verifiedAt: null, verifiedByUserId: null, notes: null, allPassed: true, items: [{ code: "NAME", label: "Applicant name", passed: true, detail: null }] });
		renderDrawer();
		openTab(/^verify$/i);
		await waitFor(() => expect(screen.getByRole("button", { name: /verify record/i })).toBeEnabled());
	});

	it("disables Verify without ADMISSION_VERIFY even when all items pass", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		vi.mocked(getApplicantVerification).mockResolvedValue({ verified: false, verifiedAt: null, verifiedByUserId: null, notes: null, allPassed: true, items: [{ code: "NAME", label: "Applicant name", passed: true, detail: null }] });
		renderDrawer();
		openTab(/^verify$/i);
		expect(await screen.findByText("Applicant name")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /verify record/i })).toBeDisabled();
	});

	it("posts the admission fee and labels it as for records only", async () => {
		vi.mocked(recordApplicantAdmissionFee).mockResolvedValue({ ...applicant, admissionFeeAmount: 500 });
		renderDrawer();
		openTab(/admission fee/i);
		expect(screen.getByText(/for records only/i)).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/^amount/i), { target: { value: "500" } });
		fireEvent.change(screen.getByLabelText(/paid on/i), { target: { value: "2026-03-01" } });
		fireEvent.click(screen.getByRole("button", { name: /save admission fee/i }));
		await waitFor(() =>
			expect(recordApplicantAdmissionFee).toHaveBeenCalledWith(7, { amount: 500, mode: "CASH", reference: null, paidOn: "2026-03-01" }),
		);
	});

	it("shows the load error and disables Save when the assessment can't be read (403)", async () => {
		vi.mocked(getApplicantAssessment).mockRejectedValue(new ApiError(403, "Forbidden"));
		renderDrawer();
		openTab(/^assessment$/i);
		expect(await screen.findByText("Forbidden")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /save assessment/i })).toBeDisabled();
	});

	it("keeps Save enabled when no assessment exists yet (404)", async () => {
		renderDrawer();
		openTab(/^assessment$/i);
		await waitFor(() => expect(getApplicantAssessment).toHaveBeenCalled());
		expect(screen.getByRole("button", { name: /save assessment/i })).toBeEnabled();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});

	it("adds a guardian contact to a walk-in applicant who has none", async () => {
		const walkIn = { ...applicant, status: "APPLICATION", guardianName: null, guardianPhone: null };
		vi.mocked(updateApplicantGuardianContact).mockResolvedValue({ ...walkIn, guardianName: "Ravi Nair", guardianPhone: "9999900000" });
		const onChanged = vi.fn();
		render(<ApplicantDetailDrawer applicant={walkIn} onClose={() => {}} onChanged={onChanged} />);
		fireEvent.click(screen.getByRole("button", { name: "Add guardian contact" }));
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/guardian name/i), { target: { value: " Ravi Nair " } });
		fireEvent.change(screen.getByLabelText(/guardian phone/i), { target: { value: "9999900000" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(updateApplicantGuardianContact).toHaveBeenCalledWith(7, { guardianName: "Ravi Nair", guardianPhone: "9999900000", guardianEmail: null }),
		);
		expect(await screen.findByText("Ravi Nair")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit guardian contact" })).toBeInTheDocument();
		expect(onChanged).toHaveBeenCalled();
	});

	it("does not offer the guardian edit without STUDENT_MANAGE or on a closed application", () => {
		const { unmount } = render(<ApplicantDetailDrawer applicant={{ ...applicant, status: "REJECTED" }} onClose={() => {}} onChanged={() => {}} />);
		expect(screen.queryByRole("button", { name: /guardian contact/i })).not.toBeInTheDocument();
		unmount();
		grant("STUDENT_VIEW");
		renderDrawer();
		expect(screen.queryByRole("button", { name: /guardian contact/i })).not.toBeInTheDocument();
	});

	it("shows the readable fee mode, never the raw enum", () => {
		render(<ApplicantDetailDrawer applicant={{ ...applicant, admissionFeeAmount: 500, admissionFeeMode: "BANK_TRANSFER" }} onClose={() => {}} onChanged={() => {}} />);
		openTab(/admission fee/i);
		expect(screen.getByRole("combobox", { name: /mode/i })).toHaveTextContent("Bank transfer");
		expect(screen.queryByText("BANK_TRANSFER")).not.toBeInTheDocument();
	});
});
