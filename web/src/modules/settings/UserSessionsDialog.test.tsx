import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import * as AuthContext from "../../auth/AuthContext";
import * as sessionsApi from "../../api/sessions";
import { ApiError } from "../../api/client";
import { UserSessionsDialog } from "./UserSessionsDialog";

vi.mock("../../api/sessions", () => ({ getUserLoginHistory: vi.fn(), listUserSessions: vi.fn(), revokeAllUserSessions: vi.fn(), revokeUserSession: vi.fn() }));

const page = { content: [], totalElements: 0 } as unknown as Awaited<ReturnType<typeof sessionsApi.getUserLoginHistory>>;
const never = () => new Promise<never>(() => {});

beforeEach(() => {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ hasAnyPermission: () => true } as unknown as ReturnType<typeof AuthContext.useAuth>);
	vi.mocked(sessionsApi.listUserSessions).mockReset().mockResolvedValue([]);
	vi.mocked(sessionsApi.getUserLoginHistory).mockReset().mockResolvedValue(page);
});

it("fetches nothing until it opens", () => {
	render(<UserSessionsDialog open={false} onClose={() => {}} userId={1} />);
	expect(sessionsApi.listUserSessions).not.toHaveBeenCalled();
	expect(sessionsApi.getUserLoginHistory).not.toHaveBeenCalled();
});

it("forgets one user's late answer when it is showing another user", async () => {
	let failFirst: (err: unknown) => void = () => {};
	vi.mocked(sessionsApi.listUserSessions).mockImplementation((id) => (id === 1 ? new Promise((_, reject) => (failFirst = reject)) : never()));
	const { rerender } = render(<UserSessionsDialog open onClose={() => {}} userId={1} />);
	rerender(<UserSessionsDialog open onClose={() => {}} userId={2} />);
	await act(async () => failFirst(new ApiError(500, "late answer")));
	expect(screen.queryByText("late answer")).not.toBeInTheDocument();
});

it("keeps a sessions error visible when the history loads fine", async () => {
	vi.mocked(sessionsApi.listUserSessions).mockRejectedValue(new ApiError(500, "sessions are down"));
	render(<UserSessionsDialog open onClose={() => {}} userId={1} />);
	expect(await screen.findByText("sessions are down")).toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Close" }));
	expect(screen.getByText("sessions are down")).toBeInTheDocument();
});
