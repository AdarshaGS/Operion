import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api/feeOverview", () => ({ getFeeOverview: vi.fn() }));
vi.mock("./StudentFeesPanel", () => ({
	StudentFeesPanel: (p: { studentEnrollmentId: number; academicYearId: number; schoolClassId: number; openAssignOnLoad?: boolean }) => (
		<div>{`panel ${p.studentEnrollmentId}/${p.academicYearId}/${p.schoolClassId} assign=${p.openAssignOnLoad}`}</div>
	),
}));

import { getFeeOverview } from "../../api/feeOverview";
import { CollectFeePage } from "./CollectFeePage";

function Fees() {
	return <div>{`fees ${useLocation().search}`}</div>;
}

function renderAt(search: string, state?: unknown) {
	render(
		<MemoryRouter initialEntries={[{ pathname: "/fees/collect", search, state }]}>
			<Routes>
				<Route path="/fees/collect" element={<CollectFeePage />} />
				<Route path="/fees" element={<Fees />} />
			</Routes>
		</MemoryRouter>,
	);
}

describe("CollectFeePage", () => {
	beforeEach(() => vi.clearAllMocks());

	it("shows the student from the URL and goes back to the ledger view it came from", () => {
		renderAt("?enrollment=3&year=5&class=7", { studentLabel: "Asha · Grade 1", backTo: "/fees?q=asha&page=2" });
		expect(screen.getByRole("heading", { name: "Asha · Grade 1" })).toBeInTheDocument();
		expect(screen.getByText("panel 3/5/7 assign=false")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Back" }));
		expect(screen.getByText("fees ?q=asha&page=2")).toBeInTheDocument();
	});

	it("looks the name up when opened from a bare link, and honours assign", async () => {
		vi.mocked(getFeeOverview).mockResolvedValue({ ledger: [{ studentEnrollmentId: 3, studentName: "Asha", classLabel: "Grade 1" }] } as never);
		renderAt("?enrollment=3&year=5&class=7&assign=1");
		expect(await screen.findByRole("heading", { name: "Asha · Grade 1" })).toBeInTheDocument();
		expect(screen.getByText("panel 3/5/7 assign=true")).toBeInTheDocument();
	});

	it("goes to the fee ledger when the URL names no student", () => {
		renderAt("");
		expect(screen.getByText(/^fees/)).toBeInTheDocument();
	});
});
