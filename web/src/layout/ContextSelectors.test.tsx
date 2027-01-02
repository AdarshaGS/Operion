import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { listAcademicYears } from "../api/academicYears";
import { ContextSelectors } from "./ContextSelectors";
import { notifyAcademicYearsChanged, readStoredAcademicYear, writeStoredAcademicYear } from "./selectedAcademicYear";

vi.mock("../api/campuses", () => ({ listCampuses: vi.fn().mockResolvedValue([]) }));
vi.mock("../api/academicYears", () => ({ listAcademicYears: vi.fn() }));

const year = (id: number, name: string, status: string, current = false) => ({ id, name, status, current, startDate: "2026-01-01", endDate: "2026-12-31" });

beforeEach(() => localStorage.clear());

it("offers only active years and replaces a stored closed year", async () => {
	writeStoredAcademicYear(2);
	vi.mocked(listAcademicYears).mockResolvedValue([year(1, "2026-2027", "ACTIVE", true), year(2, "2027-2028", "CLOSED"), year(3, "2028-2029", "DRAFT")]);
	render(<ContextSelectors />);
	const pill = await screen.findByRole("button", { name: "Academic year" });
	expect(pill).toHaveTextContent("2026-2027");
	expect(readStoredAcademicYear()).toBe(1);
	fireEvent.click(pill);
	expect(within(screen.getByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["2026-2027"]);
});

it("reloads the list when a year changes", async () => {
	vi.mocked(listAcademicYears).mockResolvedValue([year(1, "2026-2027", "ACTIVE", true)]);
	render(<ContextSelectors />);
	expect(await screen.findByRole("button", { name: "Academic year" })).toHaveTextContent("2026-2027");
	vi.mocked(listAcademicYears).mockResolvedValue([year(1, "2026-2027", "CLOSED"), year(2, "2027-2028", "ACTIVE", true)]);
	await act(async () => notifyAcademicYearsChanged());
	expect(screen.getByRole("button", { name: "Academic year" })).toHaveTextContent("2027-2028");
});
