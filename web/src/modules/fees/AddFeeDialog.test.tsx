import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	applyFee: vi.fn(),
	searchStudents: vi.fn(),
}));
vi.mock("../../api/feeStructures", () => ({ applyFee: mocks.applyFee }));
vi.mock("../../api/students", () => ({ searchStudents: mocks.searchStudents }));
vi.mock("../../api/campuses", () => ({ listCampuses: () => Promise.resolve([{ id: 1, name: "Main" }, { id: 2, name: "North" }]) }));
vi.mock("../../api/gradeLevels", () => ({ listGradeLevels: () => Promise.resolve([{ id: 1, name: "Grade 1" }, { id: 2, name: "Grade 2" }]) }));
vi.mock("../../api/schoolClasses", () => ({
	listSchoolClasses: () =>
		Promise.resolve([
			{ id: 11, academicYearId: 5, campusId: 1, campusName: "Main", gradeLevelId: 1, displayName: null, status: "ACTIVE" },
			{ id: 12, academicYearId: 5, campusId: 1, campusName: "Main", gradeLevelId: 2, displayName: null, status: "ACTIVE" },
			{ id: 21, academicYearId: 5, campusId: 2, campusName: "North", gradeLevelId: 1, displayName: null, status: "ACTIVE" },
		]),
}));
vi.mock("../../api/feeCategories", () => ({
	listFeeCategories: () =>
		Promise.resolve([
			{ id: 1, code: "TUI", name: "Tuition", status: "ACTIVE", categoryType: "TUITION", requiredAtAdmission: false },
			{ id: 2, code: "BUS", name: "Bus", status: "ACTIVE", categoryType: "TRANSPORT", requiredAtAdmission: false },
			{ id: 9, code: "HOSTEL", name: "Hostel", status: "ACTIVE", categoryType: "HOSTEL", requiredAtAdmission: false },
			{ id: 3, code: "OLD", name: "Retired", status: "INACTIVE", categoryType: "OTHER", requiredAtAdmission: false },
		]),
}));

const auth = vi.hoisted(() => ({ hostel: true }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ isModuleEnabled: (m: string) => m === "HOSTEL" && auth.hostel }) }));

import { setSelectedCampusId } from "../../layout/selectedCampus";
import { AddFeeDialog } from "./AddFeeDialog";
import { splitInstallments } from "./money";

const summary = (over: object = {}) => ({
	dryRun: true,
	studentsToCharge: 402,
	alreadyCharged: 3,
	totalAmount: 2010000,
	classes: [{ schoolClassId: 11, classLabel: "Grade 1", status: "NEW", studentsToCharge: 402, alreadyCharged: 3, message: null }],
	...over,
});

const onClose = vi.fn();
const onApplied = vi.fn();

async function pickOption(name: string, option: string | RegExp) {
	fireEvent.mouseDown(screen.getByRole("combobox", { name }));
	fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function fillBasics() {
	render(<AddFeeDialog academicYearId={5} onClose={onClose} onApplied={onApplied} />);
	await pickOption("Fee", "Tuition");
	fireEvent.change(screen.getByLabelText(/^Total amount/), { target: { value: "5000" } });
	fireEvent.change(screen.getByLabelText(/^Due date/), { target: { value: "2026-07-01" } });
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));

describe("AddFeeDialog", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		auth.hostel = true;
		setSelectedCampusId(null);
		mocks.applyFee.mockImplementation((req: { dryRun: boolean }) => Promise.resolve(summary({ dryRun: req.dryRun })));
		mocks.searchStudents.mockResolvedValue({ content: [{ id: 901, firstName: "Asha", lastName: "Rao", studentId: "S-901" }] });
	});

	it("splits 100 over 3 in paise with the remainder on the last", () => {
		expect(splitInstallments(100, ["a", "b", "c"]).map((i) => i.amount)).toEqual([33.33, 33.33, 33.34]);
	});

	it("lists active fees, without transport, and without hostel when that module is off", async () => {
		auth.hostel = false;
		render(<AddFeeDialog academicYearId={5} onClose={onClose} onApplied={onApplied} />);
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Fee" }));
		expect(await screen.findByRole("option", { name: "Tuition" })).toBeInTheDocument();
		expect(screen.queryByRole("option", { name: "Bus" })).toBeNull();
		expect(screen.queryByRole("option", { name: "Hostel" })).toBeNull();
		expect(screen.queryByRole("option", { name: "Retired" })).toBeNull();
	});

	it("prices a hostel fee for classes, saying that no one is charged", async () => {
		mocks.applyFee.mockResolvedValue(summary({ studentsToCharge: 0, alreadyCharged: 0, totalAmount: 0 }));
		render(<AddFeeDialog academicYearId={5} onClose={onClose} onApplied={onApplied} />);
		fireEvent.click(screen.getByRole("radio", { name: "Student" }));
		await pickOption("Fee", "Hostel");
		expect(screen.queryByRole("radio", { name: "Student" })).toBeNull();
		expect(screen.getByText(/Only students given a bed are charged/)).toBeInTheDocument();
		fireEvent.change(screen.getByLabelText(/^Total amount/), { target: { value: "5000" } });
		fireEvent.change(screen.getByLabelText(/^Due date/), { target: { value: "2026-07-01" } });
		next();
		expect(await screen.findByText(/set at ₹5,000 for 1 class\. No one is charged now/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(mocks.applyFee).toHaveBeenLastCalledWith(expect.objectContaining({ feeCategoryId: 9, appliesTo: "EVERYONE", dryRun: false }));
	});

	it("shows the helper text per audience, naming all campuses for Everyone", async () => {
		render(<AddFeeDialog academicYearId={5} onClose={onClose} onApplied={onApplied} />);
		expect(await screen.findByText(/All classes this year, and students who join later. All campuses./)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("radio", { name: "Class" }));
		expect(screen.getByText("The classes you pick, and students who join them later")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("radio", { name: "Student" }));
		expect(screen.getByText("Only the students you pick")).toBeInTheDocument();
	});

	it("previews with dryRun for Everyone, then applies, refreshes and closes", async () => {
		await fillBasics();
		next();
		expect(await screen.findByText(/402 students will be charged ₹5,000 each, ₹20,10,000 in total/)).toBeInTheDocument();
		expect(screen.getByText(/3 already have this fee and will be skipped/)).toBeInTheDocument();
		expect(mocks.applyFee).toHaveBeenCalledTimes(1);
		expect(mocks.applyFee.mock.calls[0][0]).toEqual({
			academicYearId: 5,
			feeCategoryId: 1,
			amount: 5000,
			installments: [{ installmentNumber: 1, dueDate: "2026-07-01", amount: 5000 }],
			appliesTo: "EVERYONE",
			schoolClassIds: [],
			studentIds: [],
			campusId: null,
			dryRun: true,
		});
		fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(mocks.applyFee).toHaveBeenCalledTimes(2);
		expect(mocks.applyFee.mock.calls[1][0].dryRun).toBe(false);
		expect(onApplied).toHaveBeenCalled();
	});

	it("sends the picked classes", async () => {
		await fillBasics();
		fireEvent.click(screen.getByRole("radio", { name: "Class" }));
		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
		await pickOption("Classes", /Grade 2/);
		next();
		await screen.findByText(/will be charged/);
		const body = mocks.applyFee.mock.calls[0][0];
		expect(body.appliesTo).toBe("CLASS");
		expect(body.schoolClassIds).toEqual([12]);
		expect(body.studentIds).toEqual([]);
	});

	it("keeps classes, students and Everyone to the campus picked in the top bar", async () => {
		setSelectedCampusId(2);
		await fillBasics();
		expect(await screen.findByText(/North only\./)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("radio", { name: "Class" }));
		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Classes" }));
		await screen.findByRole("option", { name: /Grade 1/ });
		expect(screen.getAllByRole("option")).toHaveLength(1);
		fireEvent.click(screen.getByRole("radio", { name: "Student" }));
		await waitFor(() => expect(mocks.searchStudents).toHaveBeenCalledWith(expect.objectContaining({ campusId: 2 })));
		fireEvent.click(screen.getByRole("radio", { name: "Everyone" }));
		next();
		await screen.findByText(/will be charged/);
		expect(mocks.applyFee.mock.calls[0][0]).toMatchObject({ appliesTo: "EVERYONE", campusId: 2 });
	});

	it("sends the picked student ids found by server search", async () => {
		await fillBasics();
		fireEvent.click(screen.getByRole("radio", { name: "Student" }));
		fireEvent.change(screen.getByRole("combobox", { name: "Students" }), { target: { value: "Asha" } });
		fireEvent.click(await screen.findByRole("option", { name: "Asha Rao (S-901)" }, { timeout: 3000 }));
		next();
		await screen.findByText(/will be charged/);
		const body = mocks.applyFee.mock.calls[0][0];
		expect(body.appliesTo).toBe("STUDENT");
		expect(body.studentIds).toEqual([901]);
		expect(body.schoolClassIds).toEqual([]);
	});

	it("sends equal instalments with the remainder on the last", async () => {
		await fillBasics();
		fireEvent.change(screen.getByLabelText(/^Total amount/), { target: { value: "100" } });
		fireEvent.click(screen.getByRole("checkbox", { name: "Pay in installments" }));
		fireEvent.change(screen.getByLabelText("Number of installments"), { target: { value: "3" } });
		["2026-07-01", "2026-08-01", "2026-09-01"].forEach((date, i) =>
			fireEvent.change(screen.getByLabelText(`Installment ${i + 1} due date`), { target: { value: date } }),
		);
		expect(screen.getByLabelText("Installment 3 amount")).toHaveValue("33.34");
		expect(screen.getByLabelText("Installment 3 amount")).toHaveAttribute("readonly");
		next();
		await screen.findByText(/will be charged/);
		expect(mocks.applyFee.mock.calls[0][0].installments).toEqual([
			{ installmentNumber: 1, dueDate: "2026-07-01", amount: 33.33 },
			{ installmentNumber: 2, dueDate: "2026-08-01", amount: 33.33 },
			{ installmentNumber: 3, dueDate: "2026-09-01", amount: 33.34 },
		]);
	});

	it("Back keeps the inputs", async () => {
		await fillBasics();
		next();
		await screen.findByText(/will be charged/);
		fireEvent.click(screen.getByRole("button", { name: "Back" }));
		expect(screen.getByLabelText(/^Total amount/)).toHaveValue(5000);
		expect(screen.getByLabelText(/^Due date/)).toHaveValue("2026-07-01");
		expect(screen.getByRole("combobox", { name: "Fee" })).toHaveTextContent("Tuition");
	});

	it("keeps the dialog open and shows a conflict after applying", async () => {
		await fillBasics();
		next();
		await screen.findByText(/will be charged/);
		mocks.applyFee.mockResolvedValueOnce(
			summary({
				dryRun: false,
				classes: [{ schoolClassId: 11, classLabel: "Grade 1", status: "CONFLICT", studentsToCharge: 0, alreadyCharged: 0, message: "Tuition already exists at a different amount" }],
			}),
		);
		fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		expect(await screen.findByText(/Grade 1: Tuition already exists at a different amount/)).toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
	});

	it("disables Apply when nobody would be charged, unless a class is new for Everyone", async () => {
		mocks.applyFee.mockResolvedValue(summary({ studentsToCharge: 0, classes: [{ schoolClassId: 11, classLabel: "Grade 1", status: "CONFLICT", studentsToCharge: 0, alreadyCharged: 0, message: "x" }] }));
		await fillBasics();
		next();
		await screen.findByText(/Grade 1: x/);
		expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
	});

	it("allows Apply with zero students when a class is NEW for Everyone", async () => {
		mocks.applyFee.mockResolvedValue(summary({ studentsToCharge: 0, totalAmount: 0 }));
		await fillBasics();
		next();
		await screen.findByText(/0 students will be charged/);
		expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
	});

	it("says that a class already holding the fee keeps its saved due dates", async () => {
		mocks.applyFee.mockResolvedValue(summary({ classes: [{ schoolClassId: 11, classLabel: "Grade 1", status: "EXISTING", studentsToCharge: 1, alreadyCharged: 2, message: null }] }));
		await fillBasics();
		next();
		expect(await screen.findByText(/1 class already has this fee\. The due dates saved there are kept\./)).toBeInTheDocument();
	});

	it("shows an API error in the dialog", async () => {
		const { ApiError } = await import("../../api/client");
		mocks.applyFee.mockRejectedValueOnce(new ApiError(409, "Fee already exists"));
		await fillBasics();
		next();
		const alert = await screen.findByRole("alert");
		expect(within(alert).getByText("Fee already exists")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
	});
});
