import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/hostels", () => ({ listStudentStays: vi.fn() }));
vi.mock("../../api/invoices", () => ({ listInvoices: vi.fn() }));

import type { StudentEnrollmentResponse } from "../../api/enrollments";
import { listStudentStays } from "../../api/hostels";
import { listInvoices } from "../../api/invoices";
import * as AuthContext from "../../auth/AuthContext";
import { StudentHostelCard } from "./StudentHostelCard";

const enrollment = { id: 214, studentId: 183, academicYearId: 3, schoolClassId: 24 } as StudentEnrollmentResponse;
const stay = { id: 1, hostelId: 5, hostelName: "Boys Hostel", roomNumber: "101", bedLabel: "A", fromDate: "2027-01-02", toDate: null, status: "ACTIVE", endReason: null };
const invoice = (id: number, feeCategoryType: string, outstanding: number) => ({
	id, invoiceNumber: `INV-${id}`, feeCategoryName: feeCategoryType === "HOSTEL" ? "Hostel Fee" : "Tuition Fee", feeCategoryType, dueDate: "2027-01-04", totalAmount: 10000, amountPaid: 10000 - outstanding, outstanding,
});

function renderCard(permissions: string[], feesOn = true) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => permissions.includes(code),
		hasAnyPermission: (codes: string[]) => codes.some((code) => permissions.includes(code)),
		permissionsLoaded: true,
		isModuleEnabled: () => feesOn,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	function Collect() {
		return <div>{`collect ${useLocation().search}`}</div>;
	}
	render(
		<MemoryRouter initialEntries={["/"]}>
			<Routes>
				<Route path="/" element={<StudentHostelCard studentId={183} enrollment={enrollment} />} />
				<Route path="/fees/collect" element={<Collect />} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("StudentHostelCard", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(listStudentStays).mockResolvedValue([stay] as never);
		vi.mocked(listInvoices).mockResolvedValue([invoice(1, "GENERAL", 10000), invoice(2, "HOSTEL", 10000)] as never);
	});
	afterEach(() => vi.restoreAllMocks());

	it("shows the bed and only the hostel invoices, and opens collecting", async () => {
		renderCard(["FEE_VIEW", "FEE_COLLECT"]);
		expect(await screen.findByText(/room 101, bed A/)).toBeInTheDocument();
		expect(await screen.findByRole("row", { name: /Hostel Fee INV-2/ })).toBeInTheDocument();
		expect(screen.queryByText("INV-1")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Collect hostel fee" }));
		expect(await screen.findByText("collect ?enrollment=214&year=3&class=24")).toBeInTheDocument();
	});

	it("offers no collecting once paid", async () => {
		vi.mocked(listInvoices).mockResolvedValue([invoice(2, "HOSTEL", 0)] as never);
		renderCard(["FEE_VIEW", "FEE_COLLECT"]);
		expect(await screen.findByText("INV-2")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Collect hostel fee" })).not.toBeInTheDocument();
	});

	it("does not ask for invoices without FEE_VIEW", async () => {
		renderCard(["HOSTEL_VIEW"]);
		expect(await screen.findByText(/room 101, bed A/)).toBeInTheDocument();
		expect(listInvoices).not.toHaveBeenCalled();
	});

	it("does not ask for invoices when Fees is switched off", async () => {
		renderCard(["FEE_VIEW", "FEE_COLLECT"], false);
		expect(await screen.findByText(/room 101, bed A/)).toBeInTheDocument();
		expect(listInvoices).not.toHaveBeenCalled();
	});
});
