import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { changePassword } from "../api/auth";
import { ForcePasswordChangePage } from "./ForcePasswordChangePage";
import * as AuthContext from "./AuthContext";

vi.mock("../api/auth", () => ({ changePassword: vi.fn() }));

const refreshAuth = vi.fn();
const logout = vi.fn();

function renderPage(mustChangePassword = true) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({
		mustChangePassword,
		permissionsLoaded: true,
		refreshAuth,
		logout,
	} as unknown as ReturnType<typeof AuthContext.useAuth>);
	render(
		<MemoryRouter initialEntries={["/change-password"]}>
			<Routes>
				<Route path="/change-password" element={<ForcePasswordChangePage />} />
				<Route path="/" element={<div>Home</div>} />
			</Routes>
		</MemoryRouter>,
	);
}

function fill(current: string, next: string, confirm: string) {
	fireEvent.change(screen.getByLabelText(/^Temporary password/), { target: { value: current } });
	fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: next } });
	fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: confirm } });
	fireEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("ForcePasswordChangePage", () => {
	beforeEach(() => {
		vi.mocked(changePassword).mockReset();
		refreshAuth.mockReset().mockResolvedValue(undefined);
		logout.mockReset();
	});
	afterEach(() => vi.restoreAllMocks());

	it("explains why and offers sign out", () => {
		renderPage();
		expect(screen.getByText(/created with a temporary password/)).toBeInTheDocument();
		fireEvent.click(screen.getByText("Sign out"));
		expect(logout).toHaveBeenCalled();
	});

	it("rejects a too-short new password", () => {
		renderPage();
		fill("Temp-pass-1", "short", "short");
		expect(screen.getByText("The new password must be between 8 and 72 characters")).toBeInTheDocument();
		expect(changePassword).not.toHaveBeenCalled();
	});

	it("rejects mismatching confirmation", () => {
		renderPage();
		fill("Temp-pass-1", "brand-new-pass", "brand-new-pasx");
		expect(screen.getByText("The new passwords do not match")).toBeInTheDocument();
		expect(changePassword).not.toHaveBeenCalled();
	});

	it("rejects a new password equal to the temporary one", () => {
		renderPage();
		fill("Temp-pass-1", "Temp-pass-1", "Temp-pass-1");
		expect(screen.getByText("Choose a new password different from the temporary one")).toBeInTheDocument();
		expect(changePassword).not.toHaveBeenCalled();
	});

	it("changes the password, refreshes auth and goes home", async () => {
		vi.mocked(changePassword).mockResolvedValue({ message: "ok" });
		renderPage();
		fill("Temp-pass-1", "brand-new-pass", "brand-new-pass");
		await waitFor(() => expect(screen.getByText("Home")).toBeInTheDocument());
		expect(changePassword).toHaveBeenCalledWith({ currentPassword: "Temp-pass-1", newPassword: "brand-new-pass" });
		expect(refreshAuth).toHaveBeenCalled();
	});

	it("shows the server error", async () => {
		vi.mocked(changePassword).mockRejectedValue(new ApiError(400, "Current password is incorrect"));
		renderPage();
		fill("Temp-pass-1", "brand-new-pass", "brand-new-pass");
		expect(await screen.findByText("Current password is incorrect")).toBeInTheDocument();
		expect(refreshAuth).not.toHaveBeenCalled();
	});

	it("sends users with no pending change home", () => {
		renderPage(false);
		expect(screen.getByText("Home")).toBeInTheDocument();
	});
});
