import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ searchStudents: vi.fn() }));
vi.mock("../api/students", () => ({ searchStudents: mocks.searchStudents }));

import type { StudentListRowResponse } from "../api/students";
import { setSelectedCampusId } from "../layout/selectedCampus";
import { matchesStudent } from "../utils/studentSearch";
import { StudentPicker } from "./StudentPicker";

const student = (id: number, firstName: string, lastName: string | null, admissionNumber: string) =>
	({ id, firstName, lastName, admissionNumber, studentId: `S-${id}` }) as StudentListRowResponse;
const ASHA = student(1, "Asha", "Rao", "ADM-7");
const ANIL = student(2, "Anil", "Shah", "ADM-8");

beforeEach(() => {
	mocks.searchStudents.mockReset().mockResolvedValue({ content: [ASHA, ANIL], totalElements: 2 });
	act(() => setSelectedCampusId(4));
});

describe("StudentPicker", () => {
	it("offers the top-bar campus's students, or every campus's when told to", async () => {
		const { unmount } = render(<StudentPicker value="" onChange={() => {}} />);
		await waitFor(() => expect(mocks.searchStudents).toHaveBeenLastCalledWith(expect.objectContaining({ campusId: 4 })));
		unmount();
		render(<StudentPicker value="" onChange={() => {}} allCampuses />);
		await waitFor(() => expect(mocks.searchStudents).toHaveBeenLastCalledWith(expect.objectContaining({ campusId: null })));
	});

	it("narrows on the keystroke, and does not search for the label of the picked student", async () => {
		const onChange = vi.fn();
		render(<StudentPicker value="" onChange={onChange} />);
		const input = screen.getByRole("combobox", { name: "Student" });
		await act(async () => {});
		act(() => input.focus());
		fireEvent.change(input, { target: { value: "adm-7" } });
		expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Asha Rao (S-1)"]);
		fireEvent.click(screen.getByRole("option"));
		expect(onChange).toHaveBeenCalledWith(1, ASHA);
		expect(input).toHaveValue("Asha Rao (S-1)");
		await act(async () => new Promise((done) => setTimeout(done, 350)));
		expect(mocks.searchStudents.mock.calls.map(([filters]) => filters.search)).not.toContain("Asha Rao (S-1)");
	});
});

describe("matchesStudent", () => {
	it.each([
		["asha rao", true],
		["rao asha", true],
		["as ra", true],
		["ADM-7", true],
		["", true],
		["S-1", false],
		["asha shah", false],
	])("%s -> %s", (query, expected) => expect(matchesStudent(ASHA, query)).toBe(expected));
});
