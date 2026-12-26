import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/admissions", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/admissions")>()),
	getAdmissionStatusCounts: vi.fn(),
	listAdmissionApplicants: vi.fn(),
	listDueFollowUps: vi.fn(),
	setWaitlistPosition: vi.fn(),
	transitionApplicant: vi.fn(),
}));
vi.mock("../../api/applicants", () => ({ convertApplicant: vi.fn(), inquireApplicant: vi.fn() }));
vi.mock("../../api/persons", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/persons")>()),
	createPerson: vi.fn(),
}));

import { ApiError } from "../../api/client";
import { getAdmissionStatusCounts, listAdmissionApplicants, listDueFollowUps, setWaitlistPosition, transitionApplicant, type AdmissionApplicantResponse } from "../../api/admissions";
import { AdmissionsPage } from "./AdmissionsPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => codes.includes(code),
		hasAnyPermission: (list: string[]) => list.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function applicant(id: number, name: string, status: string, extra: Partial<AdmissionApplicantResponse> = {}): AdmissionApplicantResponse {
	return {
		id,
		personName: name,
		dateOfBirth: null,
		desiredGrade: { id: 3, name: "Grade 3" },
		guardianName: null,
		guardianPhone: null,
		guardianEmail: null,
		status,
		inquiryDate: "2026-02-01",
		rejectionReason: null,
		...extra,
	};
}

const ALL_ROWS = [
	applicant(1, "Enquiry Kid", "ENQUIRY"),
	applicant(2, "Second Wait", "WAITLISTED", { waitlistPosition: 2 }),
	applicant(3, "First Wait", "WAITLISTED", { waitlistPosition: 1 }),
];

function page(content: AdmissionApplicantResponse[]) {
	return { content, page: 0, size: 20, totalElements: content.length, totalPages: 1 } as Awaited<ReturnType<typeof listAdmissionApplicants>>;
}

function renderPage() {
	return render(
		<MemoryRouter>
			<AdmissionsPage />
		</MemoryRouter>,
	);
}

async function pick(label: RegExp | string) {
	fireEvent.click(screen.getByRole("button", { name: "Filter applicants" }));
	fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(getAdmissionStatusCounts).mockResolvedValue({ ALL: 3, ENQUIRY: 1, APPLICATION: 0, ASSESSMENT: 0, OFFERED: 0, WAITLISTED: 2, CONVERTED: 0, REJECTED: 0, WITHDRAWN: 0 });
	vi.mocked(listAdmissionApplicants).mockImplementation(async (status) => page(ALL_ROWS.filter((a) => !status || status === "ALL" || a.status === status)));
	vi.mocked(listDueFollowUps).mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("AdmissionsPage status filter", () => {
	it("has no tabs and opens the filter menu with counts", async () => {
		grant("STUDENT_VIEW");
		renderPage();

		expect(await screen.findByText("Enquiry Kid")).toBeInTheDocument();
		expect(screen.queryByRole("tab")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Filter applicants" }));
		expect(await screen.findByRole("menuitem", { name: "Waitlisted (2)" })).toBeInTheDocument();
		expect(screen.getByRole("menuitem", { name: "Follow-up due" })).toBeInTheDocument();
	});

	it("Waitlisted shows only waitlisted rows in position order with a Position column", async () => {
		grant("STUDENT_VIEW");
		renderPage();
		await screen.findByText("Enquiry Kid");

		await pick(/^Waitlisted/);

		await waitFor(() => expect(screen.queryByText("Enquiry Kid")).not.toBeInTheDocument());
		expect(screen.getByRole("columnheader", { name: "Position" })).toBeInTheDocument();
		const rows = screen.getAllByRole("row");
		expect(rows[1]).toHaveTextContent("First Wait");
		expect(rows[2]).toHaveTextContent("Second Wait");
		expect(screen.getByText("Status: Waitlisted")).toBeInTheDocument();
	});

	it("search applies within the selected filter and clearing the chip resets", async () => {
		grant("STUDENT_VIEW");
		renderPage();
		await screen.findByText("Enquiry Kid");
		await pick(/^Waitlisted/);
		await waitFor(() => expect(screen.queryByText("Enquiry Kid")).not.toBeInTheDocument());

		fireEvent.change(screen.getByLabelText("Search applicants"), { target: { value: "second" } });
		await waitFor(() => expect(screen.queryByText("First Wait")).not.toBeInTheDocument());
		expect(screen.getByText("Second Wait")).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Search applicants"), { target: { value: "kid" } });
		expect(await screen.findByText(/No applicants marked Waitlisted match/)).toBeInTheDocument();

		fireEvent.click(within(screen.getByText("Status: Waitlisted").closest(".MuiChip-root") as HTMLElement).getByTestId("CancelIcon"));
		expect(await screen.findByText("Enquiry Kid")).toBeInTheDocument();
		expect(screen.queryByText("Status: Waitlisted")).not.toBeInTheDocument();
	});

	it("Follow-up due toggle lists due applicants and flags overdue ones", async () => {
		grant("STUDENT_VIEW");
		const due = applicant(1, "Enquiry Kid", "ENQUIRY", { nextFollowUpDate: "2000-01-01" });
		vi.mocked(listDueFollowUps).mockResolvedValue([due]);
		renderPage();
		await screen.findByText("Enquiry Kid");
		expect(screen.queryByTestId("follow-up-overdue")).not.toBeInTheDocument();

		await pick("Follow-up due");

		await waitFor(() => expect(screen.queryByText("Second Wait")).not.toBeInTheDocument());
		expect(screen.getByTestId("follow-up-overdue")).toHaveTextContent("Follow-up due 2000-01-01");
		expect(screen.getByText("Follow-up due", { selector: ".MuiChip-label" })).toBeInTheDocument();
	});

	it("changes a waitlist position through the row menu for STUDENT_MANAGE", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		vi.mocked(setWaitlistPosition).mockResolvedValue(ALL_ROWS[1]);
		renderPage();
		await screen.findByText("Enquiry Kid");
		await pick(/^Waitlisted/);

		fireEvent.click(await screen.findByRole("button", { name: "Actions for Second Wait" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Change position" }));
		fireEvent.change(screen.getByLabelText(/New position/), { target: { value: "0" } });
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/New position/), { target: { value: "1" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(setWaitlistPosition).toHaveBeenCalledWith(2, 1));
	});

	it("hides Change position without STUDENT_MANAGE", async () => {
		grant("STUDENT_VIEW");
		renderPage();
		await screen.findByText("Enquiry Kid");
		await pick(/^Waitlisted/);

		await screen.findByText("First Wait");
		expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
	});

	it("shows a caption when a search covers only part of the matching rows", async () => {
		grant("STUDENT_VIEW");
		vi.mocked(listAdmissionApplicants).mockImplementation(async () => ({ ...page(ALL_ROWS), totalElements: 150 }));
		renderPage();
		await screen.findByText("Enquiry Kid");
		fireEvent.change(screen.getByLabelText("Search applicants"), { target: { value: "Kid" } });

		expect(await screen.findByText(/Showing the first 3 of 150 applicants/)).toBeInTheDocument();
		await waitFor(() => expect(listAdmissionApplicants).toHaveBeenLastCalledWith("ALL", 0, 100));
	});

	it("keeps the position dialog open with the backend error and the typed value", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		vi.mocked(setWaitlistPosition).mockRejectedValue(new ApiError(400, "Position must be between 1 and 2"));
		renderPage();
		await screen.findByText("Enquiry Kid");
		await pick(/^Waitlisted/);
		fireEvent.click(await screen.findByRole("button", { name: "Actions for Second Wait" }));
		fireEvent.click(screen.getByRole("menuitem", { name: "Change position" }));
		fireEvent.change(screen.getByLabelText(/New position/), { target: { value: "9" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		const dialog = await screen.findByRole("dialog");
		expect(await within(dialog).findByText("Position must be between 1 and 2")).toBeInTheDocument();
		expect(within(dialog).getByLabelText(/New position/)).toHaveValue(9);
	});

	it("keeps the reject dialog open with the typed reason when the move fails", async () => {
		grant("STUDENT_VIEW", "STUDENT_MANAGE");
		vi.mocked(transitionApplicant).mockRejectedValue(new ApiError(409, "Cannot reject this applicant"));
		renderPage();
		await screen.findByText("Enquiry Kid");
		fireEvent.click(screen.getAllByRole("button", { name: "Move to…" })[0]);
		fireEvent.click(await screen.findByRole("menuitem", { name: "Rejected" }));
		fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "No seat" } });
		fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

		const dialog = await screen.findByRole("dialog");
		expect(await within(dialog).findByText("Cannot reject this applicant")).toBeInTheDocument();
		expect(within(dialog).getByLabelText(/Reason/)).toHaveValue("No seat");
	});
});
