import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { AppLayout } from "../../layout/AppLayout";

const HOSTEL = { id: 5, campusId: 1, campusName: "Main Campus", name: "Boys Hostel", genderPolicy: "BOYS", status: "ACTIVE", bedCount: 2, occupiedBeds: 1 };
const ROOMS = [
	{
		id: 9,
		hostelId: 5,
		floor: "1",
		roomNumber: "101",
		roomType: null,
		status: "ACTIVE",
		beds: [
			{ id: 31, label: "A", status: "ACTIVE", stayId: null, studentId: null, studentName: null },
			{ id: 32, label: "B", status: "ACTIVE", stayId: 70, studentId: 8, studentName: "Ravi Kumar" },
		],
	},
];

const api = vi.hoisted(() => ({
	listHostels: vi.fn(),
	listRooms: vi.fn(),
	listHostelResidents: vi.fn(),
	listWardens: vi.fn(),
	listWardenOptions: vi.fn(),
	listHostelFees: vi.fn(),
	listOpenInvoices: vi.fn(),
	changeBed: vi.fn(),
	updateRoom: vi.fn(),
	setBedStatus: vi.fn(),
	setRoomStatus: vi.fn(),
	addBed: vi.fn(),
	createRooms: vi.fn(),
	addWarden: vi.fn(),
	listCandidates: vi.fn(),
	allotStudents: vi.fn(),
	vacateStay: vi.fn(),
}));
vi.mock("../../api/hostels", async (original) => ({ ...(await original<object>()), ...api }));
const applyFee = vi.hoisted(() => vi.fn());
vi.mock("../../api/feeStructures", async (original) => ({ ...(await original<object>()), applyFee }));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn(async () => []) }));
vi.mock("../../api/dashboard", async (original) => ({ ...(await original<object>()), getDashboardSummary: vi.fn().mockResolvedValue({ setupChecklist: null }) }));
vi.mock("../../api/globalSearch", () => ({ globalSearch: vi.fn() }));
vi.mock("../../api/externalServices", async (original) => ({ ...(await original<object>()), listExternalServices: vi.fn().mockResolvedValue([]) }));
vi.mock("../../layout/ContextSelectors", () => ({ ContextSelectors: () => null }));
vi.mock("../../layout/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("../../layout/ProfileMenu", () => ({ ProfileMenu: () => null }));

import { AllotStudentsPage } from "./AllotStudentsPage";
import { HostelDetailPage } from "./HostelDetailPage";
import { RoomPage } from "./RoomPage";

function grant(codes: string[], disabledPaths: string[] = []) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
		hasPermission: (code: string) => codes.includes(code),
		permissionsLoaded: true,
		profile: { organisationName: "Test School" },
		isPathEnabled: (path: string) => !disabledPaths.some((off) => path.startsWith(off)),
		isModuleEnabled: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function renderDetail(path = "/hostel/5") {
	render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/hostel/:id" element={<HostelDetailPage />} />
				<Route path="/hostel/:id/allot" element={<AllotStudentsPage />} />
				<Route path="/hostel/:id/rooms" element={<RoomPage />} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	Object.values(api).forEach((fn) => fn.mockReset());
	api.listHostels.mockResolvedValue([HOSTEL]);
	api.listRooms.mockResolvedValue(ROOMS);
	api.listHostelResidents.mockResolvedValue([]);
	api.listWardens.mockResolvedValue([]);
	api.listWardenOptions.mockResolvedValue([]);
	api.listCandidates.mockResolvedValue([]);
	api.listHostelFees.mockResolvedValue([]);
	applyFee.mockReset();
	api.listOpenInvoices.mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("hostel actions by permission", () => {
	it("hides every action with only HOSTEL_VIEW", async () => {
		grant(["HOSTEL_VIEW"]);
		renderDetail();
		await screen.findByText("Room 101");
		expect(screen.getByText("Bed B: Ravi Kumar")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /Allot bed/ })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
	});

	it("offers allotting to HOSTEL_ALLOCATE and setup to HOSTEL_SETUP only", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_ALLOCATE"]);
		renderDetail();
		await screen.findByText("Room 101");
		expect(screen.getByRole("link", { name: "Allot bed A in room 101" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Actions for (room|bed)/ })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Actions for this hostel" }));
		expect(await screen.findByRole("menuitem", { name: "Allot students" })).toBeInTheDocument();
		expect(screen.queryByRole("menuitem", { name: "Add room" })).not.toBeInTheDocument();
	});
});

describe("adding rooms", () => {
	it("creates several numbered rooms from a count and beds per room", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_SETUP"]);
		api.createRooms.mockResolvedValue([]);
		renderDetail();
		await screen.findByText("Room 101");
		fireEvent.click(screen.getByRole("button", { name: "Actions for this hostel" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Add room" }));
		fireEvent.change(screen.getByLabelText(/Number of rooms/), { target: { value: "10" } });
		fireEvent.change(screen.getByLabelText(/Beds in each room/), { target: { value: "4" } });
		fireEvent.change(screen.getByLabelText(/First room number/), { target: { value: "Annex" } });
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/First room number/), { target: { value: "A-01" } });
		expect(screen.getByText("Adds rooms A-01 to A-10, 40 beds in all.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.createRooms).toHaveBeenCalledWith(5, { floor: "Ground", roomType: null, firstRoomNumber: "A-01", roomCount: 10, bedsPerRoom: 4 }));
	});
});

describe("allotting students", () => {
	const candidate = (studentId: number, studentName: string, schoolClassId = 50, genderRecorded = true) => ({
		studentId, studentName, admissionNumber: `ADM${studentId}`, academicYearId: 3, schoolClassId, className: `Grade ${schoolClassId}`, sectionName: "A", genderRecorded,
	});
	const ALLOCATE = ["HOSTEL_VIEW", "HOSTEL_ALLOCATE"];
	const FEE_MANAGE = ["FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE"];
	const HOSTEL_FEE = { feeCategoryId: 17, name: "Hostel Fee", amounts: [{ schoolClassId: 50, amount: 12000 }] };

	async function chooseFee(name: string) {
		fireEvent.mouseDown(await screen.findByRole("combobox", { name: /Hostel fee/ }));
		fireEvent.click(await screen.findByRole("option", { name }));
	}

	beforeEach(() => {
		api.listCandidates.mockResolvedValue([candidate(1, "Amit"), candidate(2, "Bala", 60)]);
		api.listHostelFees.mockResolvedValue([HOSTEL_FEE]);
		api.allotStudents.mockResolvedValue([]);
	});

	it("opens as a page from the menu, fills only the free beds and needs a fee choice", async () => {
		grant(ALLOCATE);
		renderDetail();
		await screen.findByText("Room 101");
		fireEvent.click(await screen.findByRole("button", { name: "Actions for this hostel" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Allot students" }));
		await screen.findByLabelText(/Amit/);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		fireEvent.click(await screen.findByRole("button", { name: "Select to fill beds" }));
		expect(screen.getByText("1 selected for 1 free bed")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Allot" })).toBeDisabled();
		await chooseFee("No fee");
		fireEvent.click(screen.getByLabelText(/Bala/));
		expect(screen.getByRole("button", { name: "Allot 2 students" })).toBeDisabled();
		fireEvent.click(screen.getByLabelText(/Amit/));
		fireEvent.click(screen.getByRole("button", { name: "Allot" }));
		await waitFor(() => expect(api.allotStudents).toHaveBeenCalledWith(5, expect.objectContaining({ roomId: null, bedId: null, studentIds: [2], feeCategoryId: null, genderConfirmed: false })));
		expect(await screen.findByText("Room 101")).toBeInTheDocument();
	});

	it("fills one bed with the fee already set for the class", async () => {
		grant(ALLOCATE);
		renderDetail();
		fireEvent.click(await screen.findByRole("link", { name: "Allot bed A in room 101" }));
		expect(await screen.findByText("Allot room 101, bed A")).toBeInTheDocument();
		fireEvent.click(await screen.findByLabelText(/Amit/));
		await chooseFee("Hostel Fee");
		expect(screen.getByText("1 student, ₹12,000 in hostel fees.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Allot" }));
		await waitFor(() => expect(api.allotStudents).toHaveBeenCalledWith(5, expect.objectContaining({ bedId: 31, studentIds: [1], feeCategoryId: 17 })));
		expect(applyFee).not.toHaveBeenCalled();
	});

	async function enterMissingAmount() {
		fireEvent.click(await screen.findByLabelText(/Bala/));
		await chooseFee("Hostel Fee");
		expect(screen.getByText(/No amount is set yet for Grade 60\./)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Allot" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText(/Amount per student/), { target: { value: "9000" } });
		fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: "2027-02-01" } });
		fireEvent.click(screen.getByRole("button", { name: "Allot" }));
	}

	it("sets a missing amount for the class first, then allots with the fee", async () => {
		grant([...ALLOCATE, ...FEE_MANAGE]);
		applyFee.mockResolvedValue({ classes: [{ schoolClassId: 60, classLabel: "Grade 60", status: "NEW", message: null }] });
		renderDetail("/hostel/5/allot");
		await enterMissingAmount();
		await waitFor(() => expect(api.allotStudents).toHaveBeenCalledWith(5, expect.objectContaining({ studentIds: [2], feeCategoryId: 17 })));
		expect(applyFee).toHaveBeenCalledWith(
			expect.objectContaining({ academicYearId: 3, feeCategoryId: 17, amount: 9000, appliesTo: "CLASS", schoolClassIds: [60], campusId: 1, dryRun: false, installments: [{ installmentNumber: 1, dueDate: "2027-02-01", amount: 9000 }] }),
		);
		expect(applyFee.mock.invocationCallOrder[0]).toBeLessThan(api.allotStudents.mock.invocationCallOrder[0]);
	});

	it("allots nobody when the amount is refused", async () => {
		grant([...ALLOCATE, ...FEE_MANAGE]);
		applyFee.mockResolvedValue({ classes: [{ schoolClassId: 60, classLabel: "Grade 60", status: "CONFLICT", message: "Different amount." }] });
		renderDetail("/hostel/5/allot");
		await enterMissingAmount();
		expect(await screen.findByText(/nobody was allotted. Grade 60: Different amount./)).toBeInTheDocument();
		expect(api.allotStudents).not.toHaveBeenCalled();
	});

	it("does not offer to set an amount without the fee permissions", async () => {
		grant(ALLOCATE);
		renderDetail("/hostel/5/allot");
		fireEvent.click(await screen.findByLabelText(/Bala/));
		await chooseFee("Hostel Fee");
		expect(screen.getByText(/Ask someone who manages fees/)).toBeInTheDocument();
		expect(screen.queryByLabelText(/Amount per student/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Allot" })).toBeDisabled();
	});

	it("needs a confirmation for a student whose gender is not recorded", async () => {
		grant(ALLOCATE);
		api.listHostelFees.mockResolvedValue([]);
		api.listCandidates.mockResolvedValue([candidate(3, "Chris", 50, false)]);
		renderDetail("/hostel/5/allot");
		fireEvent.click(await screen.findByLabelText(/Chris \(ADM3\)/));
		expect(screen.getByRole("button", { name: "Allot" })).toBeDisabled();
		fireEvent.click(screen.getByLabelText(/Gender is not recorded for Chris/));
		await waitFor(() => expect(screen.getByRole("button", { name: "Allot" })).toBeEnabled());
		fireEvent.click(screen.getByRole("button", { name: "Allot" }));
		await waitFor(() => expect(api.allotStudents).toHaveBeenCalledWith(5, expect.objectContaining({ studentIds: [3], genderConfirmed: true })));
	});

	it("narrows the students from the filters beside the heading", async () => {
		grant(ALLOCATE);
		renderDetail("/hostel/5/allot");
		await screen.findByLabelText(/Amit/);
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Class" }));
		fireEvent.click(await screen.findByRole("option", { name: "Grade 60 A" }));
		expect(screen.queryByLabelText(/Amit/)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Search students" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Search students" }), { target: { value: "zzz" } });
		expect(screen.getByText("No students match.")).toBeInTheDocument();
	});

	it("sends someone who may not allot back to the hostel", async () => {
		grant(["HOSTEL_VIEW"]);
		renderDetail("/hostel/5/allot");
		expect(await screen.findByText("Room 101")).toBeInTheDocument();
		expect(api.listCandidates).not.toHaveBeenCalled();
	});
});

describe("editing a room", () => {
	it("starts from the main menu, shows only the chosen room's students and saves changes", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_SETUP"]);
		api.updateRoom.mockRejectedValueOnce(new ApiError(409, "The room was changed by someone else")).mockResolvedValue({});
		api.addBed.mockResolvedValue({});
		api.setRoomStatus.mockResolvedValue({});
		const other = { ...ROOMS[0], id: 10, roomNumber: "102", beds: [{ ...ROOMS[0].beds[1], id: 40, stayId: 71, studentId: 9, studentName: "Amit Shah" }] };
		api.listRooms.mockResolvedValue([other, ...ROOMS]);
		api.setBedStatus.mockResolvedValue({});
		api.listHostelResidents.mockResolvedValue([{ id: 70, studentName: "Ravi Kumar", className: "Grade 7", sectionName: "A", fromDate: "2027-01-02", feeName: "Hostel Fee" }]);
		renderDetail();
		await screen.findByText("Room 101");
		fireEvent.click(screen.getByRole("button", { name: "Actions for this hostel" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Edit room" }));
		expect(await screen.findByText("Choose a room to see its students.")).toBeInTheDocument();
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Room" }));
		expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Room 101", "Room 102"]);
		fireEvent.click(screen.getByRole("option", { name: "Room 101" }));
		const row = (await screen.findByText("Ravi Kumar")).closest("tr")!;
		expect(screen.queryByText("Amit Shah")).not.toBeInTheDocument();
		expect(await within(row).findByText("Grade 7 A")).toBeInTheDocument();
		expect(within(row).getByText("Hostel Fee")).toBeInTheDocument();
		// Without HOSTEL_ALLOCATE nobody can be moved, vacated or allotted from here.
		expect(screen.queryByRole("button", { name: /Change bed|Vacate/ })).not.toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /Allot/ })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Retire bed A" }));
		await waitFor(() => expect(api.setBedStatus).toHaveBeenCalledWith(31, "RETIRED"));
		expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/Room type/), { target: { value: "Dormitory" } });
		const save = screen.getByRole("button", { name: "Save" });
		expect(screen.getByRole("table").compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		fireEvent.change(screen.getByLabelText(/Room type/), { target: { value: "" } });
		expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/Room type/), { target: { value: "Dormitory" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.updateRoom).toHaveBeenCalledWith(9, { roomNumber: "101", floor: "1", roomType: "Dormitory" }));
		expect(await screen.findByText("The room was changed by someone else")).toBeInTheDocument();
		expect(screen.queryByText("Room saved.")).not.toBeInTheDocument();
		api.listRooms.mockResolvedValue([other, { ...ROOMS[0], roomType: "Dormitory" }]);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Room saved.")).toBeInTheDocument();
		await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument());
		fireEvent.click(screen.getByRole("button", { name: "Actions for this room" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Close room" }));
		await waitFor(() => expect(api.setRoomStatus).toHaveBeenCalledWith(9, "INACTIVE"));
		fireEvent.click(screen.getByRole("button", { name: "Actions for this room" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Add bed" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.change(within(dialog).getByLabelText(/Bed name/), { target: { value: "C" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.addBed).toHaveBeenCalledWith(9, "C"));
	});

	it("renames the room from the menu, keeping its floor and type", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_SETUP"]);
		api.updateRoom.mockRejectedValueOnce(new ApiError(409, "Room 102 already exists")).mockResolvedValue({});
		renderDetail("/hostel/5/rooms?room=9");
		await screen.findByText("Students in room 101");
		expect(screen.queryByLabelText(/Room number/)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Actions for this room" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Rename room" }));
		const dialog = await screen.findByRole("dialog");
		const number = within(dialog).getByLabelText(/Room number/);
		expect(number).toHaveValue("101");
		expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
		fireEvent.change(number, { target: { value: "102" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(await within(dialog).findByText("Room 102 already exists")).toBeInTheDocument();
		fireEvent.change(number, { target: { value: "101A" } });
		api.listRooms.mockResolvedValue([{ ...ROOMS[0], roomNumber: "101A" }]);
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		expect(await screen.findByText("Students in room 101A")).toBeInTheDocument();
		expect(api.updateRoom).toHaveBeenLastCalledWith(9, { roomNumber: "101A", floor: "1", roomType: null });
	});

	it("folds the room controls behind the filter icon", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_SETUP"]);
		renderDetail("/hostel/5/rooms?room=9");
		await screen.findByText("Students in room 101");
		expect(screen.queryByRole("combobox", { name: "Room" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(screen.getByRole("combobox", { name: "Room" })).toBeInTheDocument();
		fireEvent.change(screen.getByRole("textbox", { name: /Room type/ }), { target: { value: "Dormitory" } });
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(screen.queryByRole("textbox", { name: /Room type/ })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(screen.getByRole("textbox", { name: /Room type/ })).toHaveValue("Dormitory");
	});

	it("shows only the students to someone who allots but does not set up", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_ALLOCATE"]);
		renderDetail("/hostel/5/rooms?room=9");
		expect(await screen.findByRole("link", { name: "Allot bed A" })).toHaveAttribute("href", "/hostel/5/allot?bed=31");
		expect(screen.queryByLabelText(/Room type/)).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Retire|Actions for this room/ })).not.toBeInTheDocument();
	});
});

describe("changing a bed", () => {
	it("is not offered when no bed is free", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_ALLOCATE"]);
		api.listRooms.mockResolvedValue([{ ...ROOMS[0], beds: [ROOMS[0].beds[1]] }]);
		renderDetail("/hostel/5/rooms?room=9");
		expect(await screen.findByRole("button", { name: "Vacate Ravi Kumar, bed B" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Change bed/ })).not.toBeInTheDocument();
	});

	it("asks for a confirmation when the gender is not recorded, then resends with it", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_ALLOCATE"]);
		api.changeBed.mockRejectedValueOnce(new ApiError(409, "The student's gender is not recorded")).mockResolvedValueOnce({});
		renderDetail("/hostel/5/rooms?room=9");
		fireEvent.click(await screen.findByRole("button", { name: "Change bed of Ravi Kumar, bed B" }));
		fireEvent.mouseDown(await screen.findByRole("combobox", { name: /Move Ravi Kumar to/ }));
		fireEvent.click(await screen.findByRole("option", { name: "Room 101, bed A" }));
		fireEvent.click(screen.getByRole("button", { name: "Move" }));
		const confirm = await screen.findByRole("checkbox");
		expect(screen.getByRole("button", { name: "Move" })).toBeDisabled();
		fireEvent.click(confirm);
		fireEvent.click(screen.getByRole("button", { name: "Move" }));
		await waitFor(() => expect(api.changeBed).toHaveBeenCalledTimes(2));
		expect(api.changeBed).toHaveBeenLastCalledWith(70, expect.objectContaining({ bedId: 31, genderConfirmed: true }));
	});
});

describe("adding a warden", () => {
	it("starts from the page menu, opens the Wardens tab and saves", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_SETUP"]);
		api.listWardenOptions.mockResolvedValue([{ staffProfileId: 4, name: "Asha Rao", employeeCode: "E4" }]);
		api.addWarden.mockResolvedValue({});
		renderDetail();
		await screen.findByText("Room 101");
		fireEvent.click(screen.getByRole("button", { name: "Actions for this hostel" }));
		fireEvent.click(await screen.findByRole("menuitem", { name: "Add warden" }));
		const dialog = await screen.findByRole("dialog");
		expect(screen.getByText("No wardens yet.")).toBeInTheDocument();
		await waitFor(() => expect(api.listWardenOptions).toHaveBeenCalled());
		fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: /Staff member/ }));
		fireEvent.click(await screen.findByRole("option", { name: "Asha Rao" }));
		fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
		await waitFor(() => expect(api.addWarden).toHaveBeenCalledWith(5, expect.objectContaining({ staffProfileId: 4, role: "WARDEN" })));
		await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
	});
});

describe("residents", () => {
	it("narrows the list with a search that starts as an icon", async () => {
		grant(["HOSTEL_VIEW"]);
		const stay = (id: number, studentName: string, roomNumber: string) => ({ id, studentName, roomNumber, bedLabel: "1", className: "Grade 1", sectionName: "A", fromDate: "2027-01-02", feeName: null });
		api.listHostelResidents.mockResolvedValue([stay(1, "Ravi Kumar", "101"), stay(2, "Amit Shah", "205")]);
		renderDetail();
		await screen.findByText("Room 101");
		expect(screen.queryByRole("button", { name: "Search residents" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Residents" }));
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Search residents" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Search residents" }), { target: { value: "205" } });
		expect(screen.getByText("Amit Shah")).toBeInTheDocument();
		expect(screen.queryByText("Ravi Kumar")).not.toBeInTheDocument();
	});
});

describe("vacating a bed", () => {
	it("lists the invoices that stay due", async () => {
		grant(["HOSTEL_VIEW", "HOSTEL_ALLOCATE"]);
		api.listOpenInvoices.mockResolvedValue([{ invoiceId: 1, invoiceNumber: "INV-7", dueDate: "2027-02-01", outstanding: 1500 }]);
		renderDetail("/hostel/5/rooms?room=9");
		fireEvent.click(await screen.findByRole("button", { name: "Vacate Ravi Kumar, bed B" }));
		const dialog = await screen.findByRole("dialog");
		expect(await within(dialog).findByText(/Later instalments stop/)).toBeInTheDocument();
		expect(within(dialog).getByText(/INV-7/)).toBeInTheDocument();
		expect(api.listOpenInvoices).toHaveBeenCalledWith(70);
	});
});

describe("navigation", () => {
	function renderNav() {
		render(
			<ThemeProvider theme={createTheme()}>
				<MemoryRouter initialEntries={["/profile"]}>
					<Routes>
						<Route element={<AppLayout />}>
							<Route path="*" element={<div>Page content</div>} />
						</Route>
					</Routes>
				</MemoryRouter>
			</ThemeProvider>,
		);
	}

	it("shows Hostel to HOSTEL_VIEW", () => {
		grant(["HOSTEL_VIEW"]);
		renderNav();
		expect(screen.getByRole("button", { name: "Hostel" })).toBeInTheDocument();
	});

	it("hides Hostel without the permission", () => {
		grant(["STUDENT_VIEW"]);
		renderNav();
		expect(screen.queryByRole("button", { name: "Hostel" })).not.toBeInTheDocument();
	});

	it("hides Hostel when the module is switched off", () => {
		grant(["HOSTEL_VIEW"], ["/hostel"]);
		renderNav();
		expect(screen.queryByRole("button", { name: "Hostel" })).not.toBeInTheDocument();
	});
});
