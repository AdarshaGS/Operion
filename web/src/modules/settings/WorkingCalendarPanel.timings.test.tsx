import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/academicYears", () => ({ listAcademicYears: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/campuses", () => ({ listCampuses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/workingCalendar", () => ({
	createWorkingCalendarEntry: vi.fn(),
	deleteWorkingCalendarEntry: vi.fn(),
	getAcademicConfiguration: vi.fn(),
	listWorkingCalendarEntries: vi.fn().mockResolvedValue([]),
	updateAcademicConfiguration: vi.fn(),
}));

import { getAcademicConfiguration, updateAcademicConfiguration } from "../../api/workingCalendar";
import { WorkingCalendarPanel } from "./WorkingCalendarPanel";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasAnyPermission: (required: string[]) => required.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

describe("WorkingCalendarPanel school timings", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(getAcademicConfiguration).mockResolvedValue({ schoolStartTime: "08:00", schoolEndTime: "15:30" } as never);
		vi.mocked(updateAcademicConfiguration).mockResolvedValue({} as never);
	});
	afterEach(() => vi.restoreAllMocks());

	it("shows the timings read-only with a pencil, no Save button", async () => {
		grant("ACADEMIC_CONFIGURATION_MANAGE");
		render(<WorkingCalendarPanel />);
		expect(await screen.findByText("8:00 AM")).toBeInTheDocument();
		expect(screen.getByText("3:30 PM")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit school timings" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^edit$/i })).not.toBeInTheDocument();
	});

	it("pencil opens the form; Save stores and returns to the read-only view", async () => {
		grant("ACADEMIC_CONFIGURATION_MANAGE");
		render(<WorkingCalendarPanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit school timings" }));
		fireEvent.change(screen.getByLabelText("End time"), { target: { value: "16:00" } });
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(updateAcademicConfiguration).toHaveBeenCalledWith({ schoolStartTime: "08:00", schoolEndTime: "16:00" }));
		expect(await screen.findByText("4:00 PM")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
	});

	it("Cancel discards the change", async () => {
		grant("ACADEMIC_CONFIGURATION_MANAGE");
		render(<WorkingCalendarPanel />);
		fireEvent.click(await screen.findByRole("button", { name: "Edit school timings" }));
		fireEvent.change(screen.getByLabelText("End time"), { target: { value: "16:00" } });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("3:30 PM")).toBeInTheDocument();
		expect(updateAcademicConfiguration).not.toHaveBeenCalled();
	});

	it("hides the pencil without the permission", async () => {
		grant();
		render(<WorkingCalendarPanel />);
		expect(await screen.findByText("8:00 AM")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Edit school timings" })).not.toBeInTheDocument();
	});
});
