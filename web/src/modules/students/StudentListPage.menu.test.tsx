import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/students", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/students")>()),
	searchStudents: vi.fn(),
}));
vi.mock("../../utils/useSchoolClassLabel", () => ({ useSchoolClassLabel: () => () => "Class" }));

import { searchStudents } from "../../api/students";
import { StudentListPage } from "./StudentListPage";

function Where() {
	return <div data-testid="where">{useLocation().pathname}</div>;
}

async function renderWith(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => codes.includes(code),
		hasAnyPermission: (list: string[]) => list.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	render(
		<MemoryRouter initialEntries={["/students"]}>
			<StudentListPage />
			<Where />
		</MemoryRouter>,
	);
	await waitFor(() => expect(searchStudents).toHaveBeenCalled());
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(searchStudents).mockResolvedValue({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 } as unknown as Awaited<ReturnType<typeof searchStudents>>);
});

describe("StudentListPage actions menu and search", () => {
	it.each([
		["Admit student", "/students/new"],
		["Certificates", "/students/certificates"],
		["Year-end promotion", "/students/promotion"],
	])("opens %s from the menu", async (label, path) => {
		await renderWith("STUDENT_MANAGE", "CERTIFICATE_VIEW", "STUDENT_ENROLLMENT_MANAGE");
		expect(screen.queryByText(label)).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Student actions" }));
		fireEvent.click(screen.getByRole("menuitem", { name: label }));
		expect(screen.getByTestId("where")).toHaveTextContent(path);
	});

	it("lists only the permitted actions", async () => {
		await renderWith("CERTIFICATE_ISSUE");
		fireEvent.click(screen.getByRole("button", { name: "Student actions" }));
		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Certificates"]);
	});

	it("hides the menu button when no action is permitted", async () => {
		await renderWith("STUDENT_VIEW");
		expect(screen.queryByRole("button", { name: "Student actions" })).not.toBeInTheDocument();
	});

	it("expands the search icon into an input that searches", async () => {
		await renderWith("STUDENT_VIEW");
		expect(screen.queryByRole("textbox", { name: "Search students" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Search students" }));
		fireEvent.change(screen.getByRole("textbox", { name: "Search students" }), { target: { value: "asha" } });
		await waitFor(() => expect(searchStudents).toHaveBeenLastCalledWith(expect.objectContaining({ search: "asha", page: 0 })));
	});
});
