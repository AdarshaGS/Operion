import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/persons", () => ({ listPersons: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/timetable", () => ({
	assignSubstitution: vi.fn(),
	listSubstitutionNeeds: vi.fn(),
	listSubstitutionsOn: vi.fn(),
	removeSubstitution: vi.fn(),
}));

import { listPersons } from "../../api/persons";
import { listSubstitutionNeeds, listSubstitutionsOn } from "../../api/timetable";
import { SubstitutionsPanel } from "./SubstitutionsPanel";

const arranged = (subjectName: string) => ({
	id: 1,
	periodLabel: "Period 2",
	startTime: "09:00:00",
	endTime: "09:45:00",
	className: "Grade 5",
	sectionName: "A",
	subjectName,
	absentTeacherName: "Asha Rao",
	substituteTeacherName: "Ravi Iyer",
});
const need = (subjectName: string) => ({ ...arranged(subjectName), entryId: 5, date: "2026-11-12", dayOfWeek: "THURSDAY", substitution: null, candidates: [] });

/** A mock answer the test settles by hand, so answers can arrive out of order. */
function deferred<T>() {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
}

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasPermission: () => true, hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(listPersons).mockResolvedValue([]);
	vi.mocked(listSubstitutionsOn).mockReset().mockResolvedValue([]);
	vi.mocked(listSubstitutionNeeds).mockReset().mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe("SubstitutionsPanel", () => {
	it("ignores a late list of arranged cover for the previous date", async () => {
		const first = deferred<unknown>();
		vi.mocked(listSubstitutionsOn)
			.mockReturnValueOnce(first.promise as never)
			.mockResolvedValue([arranged("History")] as never);
		render(<SubstitutionsPanel />, { wrapper: MemoryRouter });
		fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-12" } });
		expect(await screen.findByText("History")).toBeInTheDocument();
		await act(async () => first.resolve([arranged("Mathematics")]));
		expect(screen.getByText("History")).toBeInTheDocument();
		expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
	});

	it("ignores a late answer to an earlier slot search", async () => {
		const first = deferred<unknown>();
		vi.mocked(listSubstitutionNeeds)
			.mockReturnValueOnce(first.promise as never)
			.mockResolvedValue([need("History")] as never);
		render(
			<MemoryRouter initialEntries={["/?teacher=7&from=2026-11-12&to=2026-11-13"]}>
				<SubstitutionsPanel />
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByRole("button", { name: "Find slots" }));
		expect(await screen.findByText("History")).toBeInTheDocument();
		await act(async () => first.resolve([need("Mathematics")]));
		expect(screen.queryByText("Mathematics")).not.toBeInTheDocument();
	});
});
