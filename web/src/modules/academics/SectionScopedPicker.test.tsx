import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setSelectedCampusId } from "../../layout/selectedCampus";

const CLASSES = [
	{ id: 1, academicYearId: 1, campusId: 1, campusName: "Main Campus", gradeLevelId: 1, displayName: "LKG", status: "ACTIVE" },
	{ id: 2, academicYearId: 1, campusId: 1, campusName: "Main Campus", gradeLevelId: 2, displayName: "Grade 2", status: "ACTIVE" },
];
const SECTIONS: Record<number, { id: number; name: string }[]> = {
	1: [{ id: 10, name: "A" }],
	2: [{ id: 20, name: "B" }],
};

vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn(async () => CLASSES) }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn(async (classId: number) => SECTIONS[classId] ?? []) }));
vi.mock("./classLabel", () => ({
	useClassLabel: () => (c: { displayName: string | null }) => c.displayName ?? "Class",
}));

import { SectionScopedPicker } from "./SectionScopedPicker";

beforeEach(() => {
	act(() => setSelectedCampusId(null));
});
afterEach(cleanup);

describe("SectionScopedPicker", () => {
	it("keeps the class picked from the dropdown instead of snapping back to the first one", async () => {
		render(<SectionScopedPicker noun="its timetable" render={(sectionId, classId) => <div>{`panel ${classId}/${sectionId}`}</div>} />);
		expect(await screen.findByText("panel 1/10")).toBeInTheDocument();

		fireEvent.mouseDown(screen.getByRole("combobox", { name: "Class" }));
		fireEvent.click(await screen.findByRole("option", { name: "Grade 2" }));

		expect(await screen.findByText("panel 2/20")).toBeInTheDocument();
		expect(screen.getByRole("combobox", { name: "Class" })).toHaveTextContent("Grade 2");
		expect(screen.getByRole("combobox", { name: "Section" })).toHaveTextContent("B");
	});
});
