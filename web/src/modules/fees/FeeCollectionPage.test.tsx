import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ codes: [] as string[], overview: {} as unknown, campuses: [] as unknown[] }));
vi.mock("../../auth/useCan", () => ({ useCan: (...codes: string[]) => codes.some((c) => held.codes.includes(c)) }));
vi.mock("../../api/academicYears", () => ({ listAcademicYears: () => Promise.resolve([]) }));
vi.mock("../../api/feeOverview", () => ({ getFeeOverview: (_year: unknown, campus: unknown) => (held.campuses.push(campus), Promise.resolve(held.overview)) }));

import { setSelectedCampusId } from "../../layout/selectedCampus";
import { FeeCollectionPage } from "./FeeCollectionPage";

function Collect() {
	const { search, state } = useLocation();
	return <div data-testid="collect">{`${search} ${JSON.stringify(state)}`}</div>;
}

function renderAt(url: string) {
	render(
		<MemoryRouter initialEntries={[url]}>
			<Routes>
				<Route path="/fees" element={<FeeCollectionPage />} />
				<Route path="/fees/collect" element={<Collect />} />
				<Route path="/fees/collect-bulk" element={<Collect />} />
				<Route path="/fees/refund-bulk" element={<Collect />} />
			</Routes>
		</MemoryRouter>,
	);
}

function openMenu() {
	renderAt("/fees");
	fireEvent.click(screen.getByRole("button", { name: "Fee actions" }));
}
const openBulkMenu = () => fireEvent.click(screen.getByRole("button", { name: "Actions for selected students" }));
const items = () => screen.getAllByRole("menuitem").map((i) => i.textContent);

describe("FeeCollectionPage actions menu", () => {
	beforeEach(() => {
		held.codes = [];
		held.campuses = [];
		setSelectedCampusId(null);
		held.overview = {
			totalFees: 0, collected: 0, outstanding: 0, overdue: 0, trend: [], byClass: [], byType: [],
			ledger: Array.from({ length: 12 }, (_, i) => ({
				studentEnrollmentId: i + 1, academicYearId: 5, studentId: i + 100, studentName: `Asha ${i + 1}`, admissionNumber: `A${i + 1}`,
				schoolClassId: 7, classLabel: "Grade 1", totalFees: 100, paid: 0, outstanding: 100, nextDueDate: null, status: "UNPAID",
			})),
		};
	});

	it("lists every action for a user holding the fee permissions", () => {
		held.codes = ["FEE_COLLECT", "FEE_STRUCTURE_MANAGE", "FEE_REMINDER_SEND"];
		openMenu();
		expect(items()).toEqual(["Fee structures", "Overdue & Reminders", "Export"]);
	});

	it("shows only Export without them", () => {
		openMenu();
		expect(items()).toEqual(["Export"]);
	});

	it("restores search and page from the URL, and clicking a row carries them as the way back", async () => {
		renderAt("/fees?q=asha&page=2");
		expect(await screen.findByText("Showing 11-12 of 12 students")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Collect" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "View" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByText("A11"));
		const collect = await screen.findByTestId("collect");
		expect(collect).toHaveTextContent("?enrollment=11&year=5&class=7");
		expect(collect).toHaveTextContent('"backTo":"/fees?q=asha&page=2"');
	});

	it("opens a student from the name button, and ticking does not open them", async () => {
		renderAt("/fees");
		const box = await screen.findByRole("checkbox", { name: "Select Asha 1" });
		fireEvent.click(box);
		expect(box).toBeChecked();
		expect(screen.queryByTestId("collect")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Asha 3" }));
		expect(await screen.findByTestId("collect")).toHaveTextContent("?enrollment=3&year=5&class=7");
	});

	it("opens on unpaid students, and paid ones can be brought in", async () => {
		const ledger = (held.overview as { ledger: { outstanding: number; status: string }[] }).ledger;
		Object.assign(ledger[0], { outstanding: 0, status: "PAID" });
		Object.assign(ledger[1], { outstanding: 40, status: "PARTIAL" });
		renderAt("/fees");
		expect(await screen.findByText("Showing 1-10 of 11 students")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Asha 2" })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Asha 1" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();
		expect(screen.queryByText("With dues")).not.toBeInTheDocument();
		cleanup();
		ledger.forEach((row) => (row.outstanding = 0));
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("button", { name: "Include paid students" }));
		expect(await screen.findByText("Showing 1-10 of 12 students")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
		expect(await screen.findByText("No unpaid students match.")).toBeInTheDocument();
	});

	it("loads the campus picked in the top bar, and drops the ticks when it changes", async () => {
		setSelectedCampusId(1);
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select Asha 1" }));
		act(() => setSelectedCampusId(2));
		expect(await screen.findByRole("checkbox", { name: "Select Asha 1" })).not.toBeChecked();
		expect(held.campuses).toEqual([1, 2]);
	});

	it("goes back to the first page when the search changes", async () => {
		renderAt("/fees?q=asha&page=2");
		await screen.findByText("Showing 11-12 of 12 students");
		fireEvent.change(screen.getByRole("textbox", { name: "Search students" }), { target: { value: "ash" } });
		expect(await screen.findByText("Showing 1-10 of 12 students")).toBeInTheDocument();
	});

	it("collects from the ticked students who owe something, across pages", async () => {
		held.codes = ["FEE_COLLECT"];
		(held.overview as { ledger: { outstanding: number }[] }).ledger[1].outstanding = 0;
		renderAt("/fees?q=asha&status=ALL");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select Asha 1" }));
		fireEvent.click(screen.getByRole("checkbox", { name: "Select Asha 2" }));
		fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select Asha 12" }));
		expect(screen.getByText("3 selected · ₹200 outstanding")).toBeInTheDocument();
		openBulkMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "Bulk fee collection" }));
		expect(await screen.findByTestId("collect")).toHaveTextContent('?year=5&students=1,12 {"backTo":"/fees?q=asha&status=ALL&page=2"}');
	});

	it("shows the bulk menu only once several students are ticked, and clears them", async () => {
		held.codes = ["FEE_COLLECT"];
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select Asha 1" }));
		expect(screen.getByText("1 selected · ₹100 outstanding")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Actions for selected students" })).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("checkbox", { name: "Select all students on this page" }));
		expect(screen.getByText("10 selected · ₹1,000 outstanding")).toBeInTheDocument();
		openBulkMenu();
		expect(items()).toEqual(["Bulk fee collection", "Clear selection"]);
		fireEvent.click(screen.getByRole("menuitem", { name: "Clear selection" }));
		expect(screen.queryByText(/selected ·/)).not.toBeInTheDocument();
	});

	it("offers bulk refund and cancellation for the ticked students who paid something", async () => {
		held.codes = ["FEE_COLLECT", "FEE_REFUND_APPROVE", "FEE_PAYMENT_CANCEL"];
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all students on this page" }));
		openBulkMenu();
		expect(screen.getByRole("menuitem", { name: /Bulk refund/ })).toHaveAttribute("aria-disabled", "true");
		cleanup();
		(held.overview as { ledger: { paid: number }[] }).ledger[1].paid = 40;
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all students on this page" }));
		openBulkMenu();
		expect(items()).toEqual(["Bulk fee collection", "Bulk refund", "Bulk cancellation", "Clear selection"]);
		fireEvent.click(screen.getByRole("menuitem", { name: "Bulk refund" }));
		expect(await screen.findByTestId("collect")).toHaveTextContent("?year=5&students=2 ");
	});

	it("offers bulk collection only with FEE_COLLECT and something owed", async () => {
		renderAt("/fees");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all students on this page" }));
		openBulkMenu();
		expect(items()).toEqual(["Clear selection"]);
		cleanup();
		held.codes = ["FEE_COLLECT"];
		(held.overview as { ledger: { outstanding: number }[] }).ledger.forEach((row) => (row.outstanding = 0));
		renderAt("/fees?status=ALL");
		fireEvent.click(await screen.findByRole("checkbox", { name: "Select all students on this page" }));
		openBulkMenu();
		expect(screen.getByRole("menuitem", { name: /Bulk fee collection/ })).toHaveAttribute("aria-disabled", "true");
		expect(screen.getByText("Nothing to pay")).toBeInTheDocument();
	});
});
