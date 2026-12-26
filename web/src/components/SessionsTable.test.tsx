import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SessionResponse } from "../api/sessions";
import { SessionsTable } from "./SessionsTable";

const sessions: SessionResponse[] = [
	{ id: 1, createdAt: "2026-01-01T10:00:00Z", lastSeenAt: "2026-01-01T11:00:00Z", ipAddress: "1.1.1.1", userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0 Safari/537.36", current: true },
	{ id: 2, createdAt: "2026-01-02T10:00:00Z", lastSeenAt: null, ipAddress: "2.2.2.2", userAgent: "Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/121.0", current: false },
];

describe("SessionsTable", () => {
	it("parses the device and marks the current session", () => {
		render(<SessionsTable sessions={sessions} />);
		expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
		expect(screen.getByText("Firefox on Windows")).toBeInTheDocument();
		expect(screen.getAllByText("This device")).toHaveLength(1);
		expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument();
	});

	it("calls onRevoke with the clicked session", () => {
		const onRevoke = vi.fn();
		render(<SessionsTable sessions={sessions} onRevoke={onRevoke} />);
		fireEvent.click(screen.getAllByRole("button", { name: "Revoke" })[1]);
		expect(onRevoke).toHaveBeenCalledWith(sessions[1]);
	});
});
