import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Goal } from "../../api/performance";
import { GoalsSection } from "./GoalsSection";

const goal = { id: 1, title: "Reading club", description: null, status: "OPEN", updatedAt: "2026-02-01T10:00:00Z" } as Goal;

function show(goals: Goal[], cycleOpen = true) {
	render(
		<MemoryRouter>
			<GoalsSection goals={goals} staffFirstName="Anitha" cycleOpen={cycleOpen} canManage onAdd={vi.fn()} onUpdate={vi.fn()} />
		</MemoryRouter>,
	);
}

describe("GoalsSection header", () => {
	it("keeps the no-goals message in the info button and opens the form from the + button", async () => {
		show([]);
		expect(screen.queryByText(/^No goals have been set/)).not.toBeInTheDocument();
		fireEvent.mouseOver(screen.getByRole("button", { name: /^No goals have been set for Anitha/ }));
		expect(await screen.findByRole("tooltip")).toHaveTextContent("add the first one to start tracking it");
		fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
		expect(await screen.findByRole("dialog", { name: "Add goal" })).toBeInTheDocument();
	});

	it("drops the info button once there is a goal but keeps the + button", () => {
		show([goal]);
		expect(screen.getByText("Reading club")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /^No goals/ })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Add goal" })).toBeInTheDocument();
	});

	it("has no + button on a closed cycle", () => {
		show([], false);
		expect(screen.getByRole("button", { name: /^No goals were set for Anitha/ })).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Add goal" })).not.toBeInTheDocument();
	});
});
