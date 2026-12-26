import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { GlobalSearch, type SearchOption, type SearchPage } from "./TopbarParts";

const PAGES: SearchPage[] = [
	{ label: "Fees", path: "/fees" },
	{ label: "Collect fee", path: "/fees/collect", group: "Quick actions", keywords: "payment" },
	{ label: "Departments", path: "/settings/departments", group: "Settings", sublabel: "Manage departments", keywords: "Manage departments" },
	{ label: "Roles", path: "/settings/roles", group: "Settings", keywords: "Who may collect fees" },
];

function type(input: HTMLElement, value: string) {
	fireEvent.change(input, { target: { value } });
}

function Where() {
	return <div data-testid="path">{useLocation().pathname}</div>;
}

async function open(lookup?: (query: string) => Promise<SearchOption[]>) {
	render(
		<MemoryRouter initialEntries={["/start"]}>
			<GlobalSearch pages={PAGES} lookup={lookup} />
			<Where />
		</MemoryRouter>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Search" }));
	return screen.getByRole("combobox", { name: "Search" });
}

describe("GlobalSearch", () => {
	it("lists screens, quick actions and settings under their own headings", async () => {
		type(await open(), "fee");
		const list = screen.getByRole("listbox");
		for (const heading of ["Go to", "Quick actions", "Settings"]) expect(within(list).getByText(heading)).toBeInTheDocument();
		expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["Fees", "Collect fee", "Roles"]);
	});

	it("opens the picked record, even when two share a name", async () => {
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		const lookup = vi.fn().mockResolvedValue([
			{ label: "Anaya Rao", sublabel: "ADM-1 · Main Campus", path: "/students/1", group: "Students" },
			{ label: "Anaya Rao", sublabel: "ADM-2 · Branch Campus", path: "/students/2", group: "Students" },
		]);
		type(await open(lookup), "anaya");
		fireEvent.click(await screen.findByText("ADM-2 · Branch Campus"));
		expect(screen.getByTestId("path")).toHaveTextContent("/students/2");
		expect(errors.mock.calls.flat().join(" ")).not.toMatch(/same key/);
		errors.mockRestore();
	});

	it("Enter never opens a record found for text typed earlier", async () => {
		const lookup = vi.fn((query: string) =>
			query === "anaya"
				? Promise.resolve([{ label: "Anaya Rao", path: "/students/1", group: "Students" }])
				: new Promise<SearchOption[]>(() => {}),
		);
		const input = await open(lookup);
		type(input, "anaya");
		await screen.findByText("Anaya Rao");
		type(input, "anayax");
		fireEvent.keyDown(input, { key: "Enter" });
		expect(screen.getByTestId("path")).toHaveTextContent("/start");
	});

	it("does not look records up for a single character", async () => {
		const lookup = vi.fn().mockResolvedValue([]);
		const input = await open(lookup);
		type(input, "a");
		await new Promise((done) => setTimeout(done, 350));
		expect(lookup).not.toHaveBeenCalled();
		type(input, "an");
		await waitFor(() => expect(lookup).toHaveBeenCalledWith("an"));
	});

	it("narrows the records already found while the next lookup runs", async () => {
		const lookup = vi.fn((query: string) =>
			query === "an"
				? Promise.resolve([
						{ label: "Anaya Rao", path: "/students/1", group: "Students" },
						{ label: "Anil Shah", path: "/students/2", group: "Students" },
					])
				: new Promise<SearchOption[]>(() => {}),
		);
		const input = await open(lookup);
		type(input, "an");
		await screen.findByText("Anil Shah");
		type(input, "ana");
		expect(screen.getByText("Anaya Rao")).toBeInTheDocument();
		expect(screen.queryByText("Anil Shah")).not.toBeInTheDocument();
	});

	it("says when a lookup fails, and retries it", async () => {
		const lookup = vi.fn<(query: string) => Promise<SearchOption[]>>().mockRejectedValueOnce(new Error("down")).mockResolvedValue([{ label: "Anaya Rao", path: "/students/1", group: "Students" }]);
		type(await open(lookup), "anaya");
		fireEvent.click(await screen.findByRole("button", { name: "Search failed. Retry" }));
		expect(await screen.findByText("Anaya Rao")).toBeInTheDocument();
		expect(screen.queryByText("Search failed. Retry")).not.toBeInTheDocument();
	});
});
