import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import { listSections } from "../../api/sections";
import { SectionsPanel } from "./SectionsPanel";

vi.mock("../../api/sections", () => ({
	listSections: vi.fn(),
	createSection: vi.fn(),
	updateSection: vi.fn(),
	changeSectionStatus: vi.fn(),
}));

const section = (id: number, extra: object = {}) => ({ id, schoolClassId: 1, name: `S${id}`, capacity: null, room: null, status: "ACTIVE", ...extra });

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		hasPermission: () => true,
		hasAnyPermission: () => true,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
});

describe("SectionsPanel", () => {
	it("hides the Capacity and Room columns when no section has a value", async () => {
		vi.mocked(listSections).mockResolvedValue([section(1), section(2)] as never);
		render(<SectionsPanel classId={1} />);
		await screen.findByRole("columnheader", { name: "Name" });
		expect(screen.queryByRole("columnheader", { name: "Capacity" })).not.toBeInTheDocument();
		expect(screen.queryByRole("columnheader", { name: "Room" })).not.toBeInTheDocument();
	});

	it("shows a column once any section has a value for it", async () => {
		vi.mocked(listSections).mockResolvedValue([section(1), section(2, { capacity: 30, room: "R1" })] as never);
		render(<SectionsPanel classId={1} />);
		expect(await screen.findByRole("columnheader", { name: "Capacity" })).toBeInTheDocument();
		expect(screen.getByRole("columnheader", { name: "Room" })).toBeInTheDocument();
	});

	it("shows only the error Alert, no table, when loading fails", async () => {
		vi.mocked(listSections).mockRejectedValue(new Error("boom"));
		render(<SectionsPanel classId={1} />);
		await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Failed to load sections"));
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
	});
});
