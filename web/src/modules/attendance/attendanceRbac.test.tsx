import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { setSelectedCampusId } from "../../layout/selectedCampus";

vi.mock("../../api/attendance", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/attendance")>()),
	getMarkableSections: vi.fn(),
	getRegister: vi.fn(),
	markAttendance: vi.fn(),
}));
vi.mock("../../api/attendanceOverview", () => ({ getAttendanceOverview: vi.fn(), lockSubmittedRegisters: vi.fn(), submitDraftRegisters: vi.fn() }));
vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn() }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn() }));
vi.mock("../../api/enrollments", () => ({ listSectionEnrollments: vi.fn() }));
vi.mock("../../api/students", () => ({ listStudents: vi.fn() }));
vi.mock("../../api/persons", () => ({ listPersons: vi.fn() }));
vi.mock("../../utils/useSchoolClassLabel", () => ({ useSchoolClassLabel: () => () => "Class 5" }));

import { getMarkableSections, getRegister } from "../../api/attendance";
import { getAttendanceOverview, lockSubmittedRegisters, submitDraftRegisters, type AttendanceClassRow } from "../../api/attendanceOverview";
import { listSectionEnrollments } from "../../api/enrollments";
import { listPersons } from "../../api/persons";
import { listSchoolClasses } from "../../api/schoolClasses";
import { listSections } from "../../api/sections";
import { listStudents } from "../../api/students";
import { AttendanceOverviewPanel } from "./AttendanceOverviewPanel";
import { MarkAttendanceQuickPage } from "./MarkAttendanceQuickPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => codes.includes(code),
		hasAnyPermission: (list: string[]) => list.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

beforeEach(() => {
	vi.clearAllMocks();
	act(() => setSelectedCampusId(null));
	vi.mocked(getAttendanceOverview).mockResolvedValue({
		date: "2026-02-02",
		studentsEnrolled: 0,
		present: 0,
		absent: 0,
		late: 0,
		classesNotRecorded: 0,
		classesTotal: 0,
		classes: [],
		activity: [],
	});
	vi.mocked(listSchoolClasses).mockResolvedValue([
		{ id: 1, academicYearId: 1, campusId: 1, campusName: "Main", gradeLevelId: 5, displayName: "Class 5", status: "ACTIVE" },
	]);
	vi.mocked(listSections).mockResolvedValue([{ id: 11, schoolClassId: 1, name: "A", capacity: null, room: null, status: "ACTIVE" }]);
	vi.mocked(listSectionEnrollments).mockResolvedValue([
		{ id: 21, studentId: 31, academicYearId: 1, sectionId: 11, schoolClassId: 1, rollNumber: 1, enrollmentStatus: "ACTIVE", current: true, enrolledDate: "2026-01-01", exitDate: null, feeClearanceStatus: "NOT_REQUIRED" },
	]);
	vi.mocked(listStudents).mockResolvedValue([{ id: 31, personId: 41 } as Awaited<ReturnType<typeof listStudents>>[number]]);
	vi.mocked(listPersons).mockResolvedValue([{ id: 41, firstName: "Asha", lastName: "Rao" } as Awaited<ReturnType<typeof listPersons>>[number]]);
	vi.mocked(getRegister).mockResolvedValue(null);
});

describe("AttendanceOverviewPanel actions menu", () => {
	function classRow(sectionId: number, registerStatus: AttendanceClassRow["registerStatus"], marked: number): AttendanceClassRow {
		return {
			sectionId, schoolClassId: sectionId, className: `Class ${sectionId}`, sectionName: "A", classLabel: `Class ${sectionId} - A`, teacher: null,
			enrolled: 1, present: marked, absent: 0, late: 0, marked, ratePercent: 0, status: registerStatus ? "RECORDED" : "PENDING", registerStatus,
		};
	}

	async function renderPanel() {
		const classes = [classRow(1, "DRAFT", 1), classRow(2, "DRAFT", 1), classRow(3, "SUBMITTED", 1), classRow(4, null, 0), classRow(5, "DRAFT", 0)];
		vi.mocked(getAttendanceOverview).mockResolvedValue({
			date: "2026-02-02", studentsEnrolled: 5, present: 3, absent: 0, late: 0, classesNotRecorded: 1, classesTotal: 5, classes, activity: [],
		});
		render(
			<MemoryRouter>
				<AttendanceOverviewPanel onOpenRegister={() => {}} />
			</MemoryRouter>,
		);
		await screen.findByText("Class 1 - A");
	}
	const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Attendance actions" }));

	it("submits marked drafts and says which classes are left out", async () => {
		grant("ATTENDANCE_VIEW", "ATTENDANCE_MARK_ANY_SECTION");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "ALL", sectionIds: [], schoolClassIds: [] });
		vi.mocked(submitDraftRegisters).mockResolvedValue({ date: "2026-02-02", submittedCount: 2, skippedCount: 0 });
		await renderPanel();
		expect(screen.queryByRole("button", { name: /mark attendance/i })).not.toBeInTheDocument();

		openMenu();
		expect(screen.queryByRole("menuitem", { name: /lock all/i })).not.toBeInTheDocument();
		fireEvent.click(await screen.findByRole("menuitem", { name: "Submit all attendance (2)" }));
		expect(screen.getByText(/2 classes are not marked yet/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Submit 2" }));
		expect(await screen.findByText("Submitted 2 registers.")).toBeInTheDocument();
		expect(getAttendanceOverview).toHaveBeenCalledTimes(2);
	});

	it("counts only the class teacher's own sections", async () => {
		grant("ATTENDANCE_VIEW", "ATTENDANCE_MARK");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "OWN", sectionIds: [1], schoolClassIds: [1] });
		await renderPanel();
		openMenu();
		expect(await screen.findByRole("menuitem", { name: "Submit all attendance (1)" })).toBeInTheDocument();
	});

	it("locks submitted registers for a caller who may only lock", async () => {
		grant("ATTENDANCE_VIEW", "ATTENDANCE_LOCK");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "NONE", sectionIds: [], schoolClassIds: [] });
		vi.mocked(lockSubmittedRegisters).mockResolvedValue({ date: "2026-02-02", lockedCount: 1, skippedCount: 0 });
		await renderPanel();
		openMenu();
		expect(screen.queryByRole("menuitem", { name: /submit all/i })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: "Lock all attendance (1)" }));
		expect(screen.getByText(/4 classes are not submitted yet/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Lock 1" }));
		expect(await screen.findByText("Locked 1 register.")).toBeInTheDocument();
	});

	it("lists Filters first, and applies and clears a filter", async () => {
		grant("ATTENDANCE_VIEW", "ATTENDANCE_MARK_ANY_SECTION", "ATTENDANCE_LOCK");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "ALL", sectionIds: [], schoolClassIds: [] });
		await renderPanel();
		openMenu();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Filters", "Submit all attendance (2)", "Lock all attendance (1)"]);

		fireEvent.click(screen.getByRole("menuitem", { name: "Filters" }));
		fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Status" }));
		fireEvent.click(await screen.findByRole("option", { name: "Pending" }));
		expect(screen.queryByText("Class 1 - A")).not.toBeInTheDocument();
		expect(screen.getByText("Class 4 - A")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Clear all"));
		expect(screen.getByText("Class 1 - A")).toBeInTheDocument();
	});

	it("offers only Filters to a view-only caller", async () => {
		grant("ATTENDANCE_VIEW");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "NONE", sectionIds: [], schoolClassIds: [] });
		await renderPanel();
		openMenu();
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Filters"]);
	});
});

describe("MarkAttendanceQuickPage submit", () => {
	async function openSection() {
		render(
			<MemoryRouter>
				<MarkAttendanceQuickPage />
			</MemoryRouter>,
		);
		fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Class" }));
		fireEvent.click(await screen.findByRole("option", { name: "Class 5" }));
		await waitFor(() => expect(listSections).toHaveBeenCalled());
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Section" }));
		fireEvent.click(await screen.findByRole("option", { name: "A" }));
		await screen.findByText(/1 student/);
	}

	it("enables Submit when the markable scope covers the section", async () => {
		grant("ATTENDANCE_VIEW", "ATTENDANCE_MARK_ANY_SECTION");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "ALL", sectionIds: [], schoolClassIds: [] });
		await openSection();

		expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
		expect(screen.getByRole("button", { name: /mark all present/i })).toBeEnabled();
	});

	it("disables Submit and Mark all present when the caller can mark nothing (scope NONE)", async () => {
		grant("ATTENDANCE_VIEW");
		vi.mocked(getMarkableSections).mockResolvedValue({ scope: "NONE", sectionIds: [], schoolClassIds: [] });
		await openSection();

		expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
		expect(screen.getByRole("button", { name: /mark all present/i })).toBeDisabled();
		expect(within(screen.getByRole("alert", { hidden: false })).getByText(/permission to mark attendance/i)).toBeInTheDocument();
	});
});
