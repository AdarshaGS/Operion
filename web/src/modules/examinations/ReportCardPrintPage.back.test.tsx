import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../api/reportCards", () => ({
	renderReportCard: vi.fn(async () => ({
		logoRef: null, stampRef: null, signatureRef: null, schoolNameOverride: "Test School", addressLine: null, affiliationText: null,
		footerText: null, templateStyle: "MINIMAL", pageSize: "A4", fontStyle: "Serif", fontSize: 12, headerSubtext: null,
		studentName: "Asha Rao", admissionNumber: "A1", className: "Grade 1", sectionName: "A", examName: "Term 1", examType: "TERM",
		academicYearName: "2026-27", subjects: [], totalMarksObtained: 0, totalMaxMarks: 0, percentage: 0, overallGrade: "A", passed: true,
		classRank: null, status: "PUBLISHED", stale: false, publishedBy: null, publishedAt: "2026-01-01T00:00:00",
	})),
}));

import { ReportCardPrintPage } from "./ReportCardPrintPage";

describe("ReportCardPrintPage back", () => {
	it("goes one level up to /examinations, not back through history", async () => {
		render(
			<MemoryRouter initialEntries={["/somewhere-else", "/examinations/report-cards/5/print"]} initialIndex={1}>
				<Routes>
					<Route path="/examinations/report-cards/:reportCardId/print" element={<ReportCardPrintPage />} />
					<Route path="/examinations" element={<div>EXAMS PARENT</div>} />
					<Route path="/somewhere-else" element={<div>HISTORY PARENT</div>} />
				</Routes>
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByRole("button", { name: "Back to examinations" }));
		expect(await screen.findByText("EXAMS PARENT")).toBeInTheDocument();
	});
});
