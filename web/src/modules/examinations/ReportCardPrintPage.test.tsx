import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../api/client", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api/client")>()),
	apiFetch: vi.fn(),
}));
vi.mock("../../api/reportCards", async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	renderReportCard: vi.fn(),
}));

import { apiFetch } from "../../api/client";
import { renderReportCard } from "../../api/reportCards";
import { ReportCardPrintPage } from "./ReportCardPrintPage";

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
beforeEach(() => {
	URL.createObjectURL = vi.fn(() => "blob:logo");
	URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
	URL.createObjectURL = originalCreate;
	URL.revokeObjectURL = originalRevoke;
});

it("loads the logo by its reference and holds Print until it has arrived", async () => {
	vi.mocked(renderReportCard).mockResolvedValue({ logoRef: "abc.png", stampRef: null, signatureRef: null, templateStyle: "CLASSIC", subjects: [], fontStyle: "Serif", fontSize: 12, pageSize: "A4", totalMarksObtained: 0, totalMaxMarks: 0, percentage: 0, overallGrade: "A", passed: true, classRank: null, status: "PUBLISHED", stale: false, publishedAt: "2026-01-01T00:00:00Z" } as never);
	let answer: (r: Response) => void = () => {};
	vi.mocked(apiFetch).mockReturnValue(new Promise((resolve) => (answer = resolve)));
	render(
		<MemoryRouter initialEntries={["/report-cards/4"]}>
			<Routes>
				<Route path="/report-cards/:reportCardId" element={<ReportCardPrintPage />} />
			</Routes>
		</MemoryRouter>,
	);
	expect(await screen.findByRole("button", { name: "Print" })).toBeDisabled();
	expect(apiFetch).toHaveBeenCalledWith("/uploads/abc.png");

	await act(async () => answer(new Response(new Blob(["x"]), { status: 200 })));
	expect(await screen.findByAltText("Logo")).toHaveAttribute("src", "blob:logo");
	expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
});
