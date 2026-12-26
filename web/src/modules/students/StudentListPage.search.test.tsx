import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/students", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/students")>()),
	searchStudents: vi.fn(),
}));
vi.mock("../../utils/useSchoolClassLabel", () => ({ useSchoolClassLabel: () => () => "Class" }));
vi.mock("./TransferRequestsInboxPanel", () => ({ TransferRequestsInboxPanel: () => null }));

import { searchStudents } from "../../api/students";
import { StudentListPage } from "./StudentListPage";

type Result = Awaited<ReturnType<typeof searchStudents>>;
const row = (id: number, firstName: string) => ({ id, firstName, lastName: "Rao", admissionNumber: `ADM-${id}`, status: "ACTIVE" });
const result = (rows: ReturnType<typeof row>[], totalElements: number) => ({ content: rows, totalElements }) as unknown as Result;

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasPermission: () => true, hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
});

it("previews loaded students while typing and only says none match once the server has", async () => {
	let answer: (value: Result) => void = () => {};
	vi.mocked(searchStudents).mockImplementation(({ search }) => (search ? new Promise((resolve) => (answer = resolve)) : Promise.resolve(result([row(1, "Asha"), row(2, "Anil")], 60))));
	render(
		<MemoryRouter>
			<StudentListPage />
		</MemoryRouter>,
	);
	await screen.findByText("Anil Rao");
	expect(screen.getByLabelText("Go to next page")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Search students" }));
	const input = screen.getByRole("textbox", { name: "Search students" });

	fireEvent.change(input, { target: { value: "asha" } });
	expect(screen.getByText("Asha Rao")).toBeInTheDocument();
	expect(screen.queryByText("Anil Rao")).not.toBeInTheDocument();
	expect(screen.queryByLabelText("Go to next page")).not.toBeInTheDocument();
	expect(screen.getByRole("progressbar", { name: "Loading students" })).toBeInTheDocument();

	fireEvent.change(input, { target: { value: "zoya" } });
	expect(screen.queryByText("No students match these filters.")).not.toBeInTheDocument();
	await waitFor(() => expect(searchStudents).toHaveBeenLastCalledWith(expect.objectContaining({ search: "zoya", page: 0 })));
	await act(async () => answer(result([], 0)));
	expect(screen.getByText("No students match these filters.")).toBeInTheDocument();
	expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});
