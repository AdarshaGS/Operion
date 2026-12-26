import { fireEvent, render, screen } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { globalSearch } from "../api/globalSearch";
import { AppLayout } from "./AppLayout";

let permissions: string[] = [];
let disabledPaths: string[] = [];

vi.mock("../auth/AuthContext", () => ({
	useAuth: () => ({
		hasAnyPermission: (codes: string[]) => codes.some((code) => permissions.includes(code)),
		hasPermission: (code: string) => permissions.includes(code),
		permissionsLoaded: true,
		profile: { organisationName: "Test School" },
		isPathEnabled: (path: string) => !disabledPaths.some((off) => path.startsWith(off)),
		isModuleEnabled: () => true,
	}),
}));
vi.mock("../api/globalSearch", () => ({ globalSearch: vi.fn() }));
vi.mock("../api/externalServices", async (original) => ({ ...(await original<object>()), listExternalServices: vi.fn().mockResolvedValue([]) }));
vi.mock("./selectedAcademicYear", async (original) => ({ ...(await original<object>()), useSelectedAcademicYearId: () => 12 }));
vi.mock("./ContextSelectors", () => ({ ContextSelectors: ({ search }: { search: React.ReactNode }) => <>{search}</> }));
vi.mock("./NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("./ProfileMenu", () => ({ ProfileMenu: () => null }));

function type(input: HTMLElement, value: string) {
	fireEvent.change(input, { target: { value } });
}

function Where() {
	return <div data-testid="path">{useLocation().pathname}</div>;
}

async function search(text: string) {
	render(
		<ThemeProvider theme={createTheme()}>
			<MemoryRouter initialEntries={["/start"]}>
				<Where />
				<Routes>
					<Route element={<AppLayout />}>
						<Route path="*" element={null} />
					</Route>
				</Routes>
			</MemoryRouter>
		</ThemeProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Search" }));
	type(screen.getByRole("combobox", { name: "Search" }), text);
}

describe("AppLayout search", () => {
	beforeEach(() => {
		permissions = [];
		disabledPaths = [];
		vi.mocked(globalSearch).mockReset().mockResolvedValue([]);
	});

	it.each([
		["STUDENT", null, "/students/5"],
		["GUARDIAN", null, "/students/5"],
		["STAFF", null, "/hr/staff/5"],
		["CLASS", null, "/academics/classes/5"],
		["SECTION", 3, "/academics/classes/3/sections/5"],
	] as const)("opens a %s result on its own page", async (type, parentId, path) => {
		vi.mocked(globalSearch).mockResolvedValue([{ type, id: 5, parentId, label: "Zzyx", sublabel: "Main Campus" }]);
		await search("zzyx");
		fireEvent.click(await screen.findByText("Zzyx"));
		expect(screen.getByTestId("path")).toHaveTextContent(path);
		expect(globalSearch).toHaveBeenCalledWith("zzyx", 12);
	});

	it("offers a quick action only with its permission", async () => {
		await search("collect fee");
		expect(screen.queryByRole("option", { name: "Collect fee" })).not.toBeInTheDocument();
	});

	it("starts a quick action the caller may use", async () => {
		permissions = ["FEE_COLLECT"];
		await search("collect fee");
		fireEvent.click(screen.getByRole("option", { name: "Collect fee" }));
		expect(screen.getByTestId("path")).toHaveTextContent("/fees/collect");
	});

	it("hides a quick action whose module is switched off", async () => {
		permissions = ["FEE_COLLECT"];
		disabledPaths = ["/fees"];
		await search("collect fee");
		expect(screen.queryByRole("option", { name: "Collect fee" })).not.toBeInTheDocument();
	});

	it("opens a settings page, and hides one the caller may not use", async () => {
		await search("global conf");
		expect(screen.queryByRole("option", { name: /Global configurations/ })).not.toBeInTheDocument();
		type(screen.getByRole("combobox", { name: "Search" }), "departments");
		fireEvent.click(screen.getByRole("option", { name: /^Departments/ }));
		expect(screen.getByTestId("path")).toHaveTextContent("/settings/departments");
	});
});
