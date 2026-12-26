import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { act } from "react";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock("../../api/auth", () => ({ me: vi.fn() }));
vi.mock("../../api/profileChangeRequests", () => ({ listOwnProfileChangeRequests: vi.fn(), submitOwnProfileChangeRequest: vi.fn() }));
vi.mock("../../api/sessions", () => ({ getMyLoginHistory: vi.fn(), listMySessions: vi.fn(), revokeMySession: vi.fn(), signOutOtherSessions: vi.fn() }));

import { me } from "../../api/auth";
import { listOwnProfileChangeRequests } from "../../api/profileChangeRequests";
import { getMyLoginHistory, listMySessions } from "../../api/sessions";
import { ProfilePage } from "./ProfilePage";

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(me).mockResolvedValue({ userId: 7, firstName: "Asha", lastName: "Rao", roles: [] } as unknown as Awaited<ReturnType<typeof me>>);
	vi.mocked(listOwnProfileChangeRequests).mockResolvedValue([]);
	vi.mocked(listMySessions).mockResolvedValue([]);
	vi.mocked(getMyLoginHistory).mockResolvedValue({ content: [], totalElements: 0 } as unknown as Awaited<ReturnType<typeof getMyLoginHistory>>);
});

async function renderPage() {
	const router = createMemoryRouter([{ path: "/profile", element: <ProfilePage /> }], { initialEntries: ["/profile"] });
	render(<RouterProvider router={router} />);
	await screen.findByText("Asha");
	return router;
}

test("the page shows only the details, with the three sections in the menu", async () => {
	await renderPage();
	expect(screen.queryByText("Change requests")).toBeNull();
	expect(listMySessions).not.toHaveBeenCalled();
	expect(getMyLoginHistory).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: "Profile options" }));
	expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Recent sign-in activity", "Change requests", "Where you're signed in"]);
});

test.each([
	["Recent sign-in activity", () => getMyLoginHistory],
	["Change requests", () => listOwnProfileChangeRequests],
	["Where you're signed in", () => listMySessions],
])("%s opens from the menu; the back button and browser Back both return", async (label, api) => {
	const router = await renderPage();
	const open = async () => {
		fireEvent.click(screen.getByRole("button", { name: "Profile options" }));
		fireEvent.click(screen.getByRole("menuitem", { name: label }));
		expect(await screen.findByRole("heading", { name: label, hidden: true })).toBeTruthy();
		expect(screen.queryByText("Asha")).toBeNull();
	};
	await open();
	expect(api()).toHaveBeenCalled();
	fireEvent.click(screen.getByText("Back to my profile"));
	expect(await screen.findByText("Asha")).toBeTruthy();

	await open();
	await act(() => router.navigate(-1));
	expect(await screen.findByText("Asha")).toBeTruthy();
});
