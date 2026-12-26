import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";

vi.mock("../../api/schoolClasses", () => ({ listSchoolClasses: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/sections", () => ({ listSections: vi.fn().mockResolvedValue([]) }));
vi.mock("../../api/students", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/students")>()),
	searchStudents: vi.fn(),
}));
vi.mock("../../utils/useSchoolClassLabel", () => ({
	useSchoolClassLabel: () => (c: { displayName: string | null }) => c.displayName ?? "Class",
}));
vi.mock("../admissions/AdmissionsPage", () => ({ AdmissionsPage: () => <div>admissions-content</div> }));

import { searchStudents } from "../../api/students";
import { StudentListPage } from "./StudentListPage";

function grant(...codes: string[]) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: (code: string) => codes.includes(code),
		hasAnyPermission: (list: string[]) => list.some((code) => codes.includes(code)),
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
}

function Where() {
	const loc = useLocation();
	return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderAt(url: string) {
	return render(
		<MemoryRouter initialEntries={[url]}>
			<Routes>
				<Route path="/admissions" element={<Navigate to="/students?tab=admissions" replace />} />
				<Route path="/students" element={<StudentListPage />} />
			</Routes>
			<Where />
		</MemoryRouter>,
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(searchStudents).mockResolvedValue({
		content: [],
		page: 0,
		size: 20,
		totalElements: 0,
		totalPages: 0,
	} as unknown as Awaited<ReturnType<typeof searchStudents>>);
});

describe("StudentListPage Admissions tab", () => {
	it("shows the Admissions tab with STUDENT_VIEW and switches via the URL", async () => {
		grant("STUDENT_VIEW");
		renderAt("/students");
		await waitFor(() => expect(searchStudents).toHaveBeenCalled());
		expect(screen.queryByText("admissions-content")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Admissions" }));
		expect(await screen.findByText("admissions-content")).toBeInTheDocument();
		expect(screen.getByTestId("where")).toHaveTextContent("/students?tab=admissions");
		fireEvent.click(screen.getByRole("tab", { name: "Students" }));
		expect(screen.getByTestId("where")).toHaveTextContent(/^\/students$/);
	});

	it("renders admissions content for ?tab=admissions", async () => {
		grant("STUDENT_VIEW");
		renderAt("/students?tab=admissions");
		expect(await screen.findByText("admissions-content")).toBeInTheDocument();
	});

	it("hides the tab, and ignores ?tab=admissions, without STUDENT_VIEW", async () => {
		grant();
		renderAt("/students?tab=admissions");
		await waitFor(() => expect(searchStudents).toHaveBeenCalled());
		expect(screen.queryByRole("tab", { name: "Admissions" })).not.toBeInTheDocument();
		expect(screen.queryByText("admissions-content")).not.toBeInTheDocument();
	});

	it("redirects /admissions to the Admissions tab", async () => {
		grant("STUDENT_VIEW");
		renderAt("/admissions");
		expect(await screen.findByText("admissions-content")).toBeInTheDocument();
		expect(screen.getByTestId("where")).toHaveTextContent("/students?tab=admissions");
	});
});
