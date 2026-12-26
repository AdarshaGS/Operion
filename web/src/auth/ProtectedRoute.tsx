import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export const CHANGE_PASSWORD_PATH = "/change-password";

export function ProtectedRoute() {
	const { isAuthenticated, mustChangePassword } = useAuth();
	const { pathname } = useLocation();
	if (!isAuthenticated) {
		// Logged-out visitors at the bare root see the public home page; every other path needs a login.
		return <Navigate to={pathname === "/" ? "/welcome" : "/login"} replace />;
	}
	// A login still on its temporary password can reach nothing but the change-password page.
	if (mustChangePassword && pathname !== CHANGE_PASSWORD_PATH) {
		return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
	}
	return <Outlet />;
}
