import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LoginEventResponse } from "../api/sessions";
import { LoginHistoryTable } from "./LoginHistoryTable";

const events: LoginEventResponse[] = [
	{ id: 1, createdAt: "2026-01-01T10:00:00Z", outcome: "SUCCESS", email: "a@x.test", userId: 1, ipAddress: "1.1.1.1", userAgent: null },
	{ id: 2, createdAt: "2026-01-01T09:00:00Z", outcome: "BAD_CREDENTIALS", email: "b@x.test", userId: null, ipAddress: null, userAgent: null },
	{ id: 3, createdAt: "2026-01-01T08:00:00Z", outcome: "LOCKED_OUT", email: "c@x.test", userId: 3, ipAddress: null, userAgent: null },
];

describe("LoginHistoryTable", () => {
	it("renders a labelled outcome chip per event", () => {
		render(<LoginHistoryTable events={events} page={0} pageSize={10} totalElements={3} onPageChange={() => {}} />);
		expect(screen.getByText("Success")).toBeInTheDocument();
		expect(screen.getByText("Wrong password")).toBeInTheDocument();
		expect(screen.getByText("Locked out")).toBeInTheDocument();
		expect(screen.getByText("Success").closest(".MuiChip-root")).toHaveClass("MuiChip-colorSuccess");
		expect(screen.getByText("Wrong password").closest(".MuiChip-root")).toHaveClass("MuiChip-colorError");
	});

	it("asks the parent for the next page", () => {
		const onPageChange = vi.fn();
		render(<LoginHistoryTable events={events} page={0} pageSize={10} totalElements={25} onPageChange={onPageChange} />);
		fireEvent.click(screen.getByRole("button", { name: /next page/i }));
		expect(onPageChange).toHaveBeenCalledWith(1);
	});
});
