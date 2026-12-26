import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "./ProtectedRoute";
import * as AuthContext from "./AuthContext";

function renderAt(path: string, isAuthenticated: boolean, mustChangePassword = false) {
	vi.spyOn(AuthContext, "useAuth").mockReturnValue({ isAuthenticated, mustChangePassword } as ReturnType<typeof AuthContext.useAuth>);
	render(
		<MemoryRouter initialEntries={[path]}>
			<Routes>
				<Route path="/welcome" element={<div>Home page</div>} />
				<Route path="/login" element={<div>Login page</div>} />
				<Route element={<ProtectedRoute />}>
					<Route path="/" element={<div>Root</div>} />
					<Route path="/change-password" element={<div>Change password page</div>} />
					<Route path="/students" element={<div>Students</div>} />
				</Route>
			</Routes>
		</MemoryRouter>,
	);
}

describe("ProtectedRoute", () => {
	afterEach(() => vi.restoreAllMocks());

	it("sends a logged-out visitor at / to the home page", () => {
		renderAt("/", false);
		expect(screen.getByText("Home page")).toBeInTheDocument();
	});

	it("sends a logged-out visitor on any other path to /login", () => {
		renderAt("/students", false);
		expect(screen.getByText("Login page")).toBeInTheDocument();
	});

	it("renders the route for an authenticated user", () => {
		renderAt("/", true);
		expect(screen.getByText("Root")).toBeInTheDocument();
	});

	it("redirects every in-app route to /change-password while the password change is pending", () => {
		renderAt("/students", true, true);
		expect(screen.getByText("Change password page")).toBeInTheDocument();
	});

	it("lets the pending user stay on /change-password", () => {
		renderAt("/change-password", true, true);
		expect(screen.getByText("Change password page")).toBeInTheDocument();
	});
});
