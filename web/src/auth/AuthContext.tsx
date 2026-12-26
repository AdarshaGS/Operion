import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
	claimInvite as claimInviteRequest,
	claimStaffInvite as claimStaffInviteRequest,
	login as loginRequest,
	logout as logoutRequest,
	logoutAll as logoutAllRequest,
	me as meRequest,
} from "../api/auth";
import { getPortalIdentity, type PortalIdentity } from "../api/portal";
import { moduleForPath } from "./modules";
import {
	clearSession,
	getSession,
	onSessionChangedElsewhere,
	onSessionCleared,
	setSession,
	type StoredSession,
} from "../api/tokenStore";

export interface Profile {
	personId: number | null;
	personName: string | null;
	email: string | null;
	roleNames: string[];
	organisationName: string | null;
}

interface AuthContextValue {
	session: StoredSession | null;
	isAuthenticated: boolean;
	/** True once the initial /auth/me fetch (or its absence, when logged out) has resolved. */
	permissionsLoaded: boolean;
	profile: Profile | null;
	/** Routing gate resolved alongside /auth/me - null until permissionsLoaded, or when logged out. */
	portalIdentity: PortalIdentity | null;
	/** True while the login carries a temporary password - every route but /change-password is gated. */
	mustChangePassword: boolean;
	/** Re-reads /auth/me, e.g. after the forced password change cleared the flag. */
	refreshAuth: () => Promise<void>;
	hasPermission: (code: string) => boolean;
	hasAnyPermission: (codes: string[]) => boolean;
	/** False when the platform owner switched this module off for the organisation. */
	isModuleEnabled: (code: string) => boolean;
	/** Same check keyed by route - true for core routes that belong to no module. */
	isPathEnabled: (path: string) => boolean;
	/** Re-reads which modules are switched off - after the School Starter Pack chooses them, no re-login needed. */
	refreshModules: () => Promise<void>;
	login: (organisationSlug: string, email: string, password: string) => Promise<void>;
	claimInvite: (organisationSlug: string, token: string, password: string) => Promise<void>;
	claimStaffInvite: (organisationSlug: string, token: string, password: string) => Promise<void>;
	/** Ends this device's session only. */
	logout: () => Promise<void>;
	/** Ends every session of the user, on all devices. */
	logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
	const [session, setSessionState] = useState<StoredSession | null>(() => getSession());
	const [permissions, setPermissions] = useState<Set<string>>(new Set());
	const [isOwner, setIsOwner] = useState(false);
	const [disabledModules, setDisabledModules] = useState<Set<string>>(new Set());
	const [permissionsLoaded, setPermissionsLoaded] = useState(false);
	const [profile, setProfile] = useState<Profile | null>(null);
	const [portalIdentity, setPortalIdentity] = useState<PortalIdentity | null>(null);
	const [mustChangePassword, setMustChangePassword] = useState(false);

	useEffect(() => onSessionCleared(() => setSessionState(null)), []);
	// Another tab logged out (token removed), or signed in as someone else: follow it, so this tab
	// neither keeps showing a session whose token is gone nor mixes one user's UI with another's token.
	useEffect(() => onSessionChangedElsewhere((stored) => setSessionState((current) => (current?.token === stored?.token ? current : stored))), []);

	useEffect(() => {
		if (!session) {
			setPermissions(new Set());
			setIsOwner(false);
			setDisabledModules(new Set());
			setProfile(null);
			setPortalIdentity(null);
			setMustChangePassword(false);
			setPermissionsLoaded(true);
			return;
		}
		setPermissionsLoaded(false);
		// While the password change is pending the backend 403s everything but /auth/me, so the portal
		// identity call is allowed to fail without losing the flag.
		Promise.all([meRequest(), getPortalIdentity().catch(() => null)])
			.then(([response, identity]) => {
				setPermissions(new Set(response.permissions));
				setIsOwner(response.owner === true);
				setMustChangePassword(response.mustChangePassword === true);
				setDisabledModules(new Set(response.disabledModules ?? []));
				setProfile({
					personId: response.personId,
					personName: response.personName,
					email: response.email,
					roleNames: response.roleNames,
					organisationName: response.organisationName,
				});
				setPortalIdentity(identity);
			})
			.finally(() => setPermissionsLoaded(true));
	}, [session]);

	const applySession = useCallback((response: { token: string; expiresAt: string; userId: number; organisationId: number }, organisationSlug: string) => {
		const newSession: StoredSession = {
			token: response.token,
			expiresAt: response.expiresAt,
			userId: response.userId,
			organisationId: response.organisationId,
			organisationSlug: organisationSlug.trim() || undefined,
		};
		setSession(newSession);
		setSessionState(newSession);
	}, []);

	const login = useCallback(
		async (organisationSlug: string, email: string, password: string) => {
			applySession(await loginRequest({ organisationSlug, email, password }), organisationSlug);
		},
		[applySession],
	);

	const claimInvite = useCallback(
		async (organisationSlug: string, token: string, password: string) => {
			applySession(await claimInviteRequest({ organisationSlug, token, password }), organisationSlug);
		},
		[applySession],
	);

	const claimStaffInvite = useCallback(
		async (organisationSlug: string, token: string, password: string) => {
			applySession(await claimStaffInviteRequest({ organisationSlug, token, password }), organisationSlug);
		},
		[applySession],
	);

	/** Best-effort - the local session is cleared either way, even if the backend call
	 * fails (network down, token already expired), same tolerance client.ts already has
	 * for a 401 clearing the session rather than surfacing an error. */
	const logout = useCallback(async () => {
		try {
			await logoutRequest();
		} catch {
			// Local session is still cleared below - see comment above.
		}
		clearSession();
		setSessionState(null);
	}, []);

	const logoutAll = useCallback(async () => {
		try {
			await logoutAllRequest();
		} catch {
			// Same tolerance as logout - the local session is cleared regardless.
		}
		clearSession();
		setSessionState(null);
	}, []);

	// Mirrors the backend's PermissionChecker: the Owner membership and an ALL_FUNCTIONS grant
	// both bypass the granular check, so neither needs every catalog code enumerated onto the role.
	const holdsEverything = isOwner || permissions.has("ALL_FUNCTIONS");
	const hasPermission = useCallback((code: string) => holdsEverything || permissions.has(code), [holdsEverything, permissions]);
	const hasAnyPermission = useCallback(
		(codes: string[]) => holdsEverything || codes.some((code) => permissions.has(code)),
		[holdsEverything, permissions],
	);
	const isModuleEnabled = useCallback((code: string) => !disabledModules.has(code), [disabledModules]);
	const isPathEnabled = useCallback(
		(path: string) => {
			const code = moduleForPath(path);
			return code === null || !disabledModules.has(code);
		},
		[disabledModules],
	);

	const refreshAuth = useCallback(async () => {
		const [response, identity] = await Promise.all([meRequest(), getPortalIdentity().catch(() => null)]);
		setPermissions(new Set(response.permissions));
		setIsOwner(response.owner === true);
		setDisabledModules(new Set(response.disabledModules ?? []));
		setMustChangePassword(response.mustChangePassword === true);
		setProfile({
			personId: response.personId,
			personName: response.personName,
			email: response.email,
			roleNames: response.roleNames,
			organisationName: response.organisationName,
		});
		setPortalIdentity(identity);
	}, []);

	const refreshModules = useCallback(async () => {
		const response = await meRequest();
		setDisabledModules(new Set(response.disabledModules ?? []));
	}, []);

	const value = useMemo<AuthContextValue>(
		() => ({
			session,
			isAuthenticated: session !== null,
			permissionsLoaded,
			profile,
			portalIdentity,
			mustChangePassword,
			refreshAuth,
			hasPermission,
			hasAnyPermission,
			isModuleEnabled,
			refreshModules,
			isPathEnabled,
			login,
			claimInvite,
			claimStaffInvite,
			logout,
			logoutAll,
		}),
		[
			session,
			permissionsLoaded,
			profile,
			portalIdentity,
			mustChangePassword,
			refreshAuth,
			hasPermission,
			hasAnyPermission,
			isModuleEnabled,
			refreshModules,
			isPathEnabled,
			login,
			claimInvite,
			claimStaffInvite,
			logout,
			logoutAll,
		],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
}
