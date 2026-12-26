import { api, type PageResponse } from "./client";
import type { AckResponse } from "./auth";

export interface SessionResponse {
	id: number;
	createdAt: string;
	lastSeenAt: string | null;
	ipAddress: string | null;
	userAgent: string | null;
	/** True for the session making this request (only meaningful on the /me endpoints). */
	current: boolean;
}

export type LoginOutcome =
	| "SUCCESS"
	| "BAD_CREDENTIALS"
	| "LOCKED_OUT"
	| "INACTIVE_USER"
	| "NO_ACTIVE_MEMBERSHIP"
	| "ORGANISATION_CLOSED";

export const LOGIN_OUTCOMES: LoginOutcome[] = [
	"SUCCESS",
	"BAD_CREDENTIALS",
	"LOCKED_OUT",
	"INACTIVE_USER",
	"NO_ACTIVE_MEMBERSHIP",
	"ORGANISATION_CLOSED",
];

export interface LoginEventResponse {
	id: number;
	createdAt: string;
	outcome: LoginOutcome;
	email: string | null;
	userId: number | null;
	ipAddress: string | null;
	userAgent: string | null;
}

export interface LoginHistoryFilters {
	userId?: number | null;
	outcome?: LoginOutcome | "" | null;
	email?: string | null;
	from?: string | null;
	to?: string | null;
	page?: number;
	size?: number;
}

function buildQuery(filters: LoginHistoryFilters): string {
	const params = new URLSearchParams();
	if (filters.userId != null) params.set("userId", String(filters.userId));
	if (filters.outcome) params.set("outcome", filters.outcome);
	if (filters.email) params.set("email", filters.email);
	if (filters.from) params.set("from", filters.from);
	if (filters.to) params.set("to", filters.to);
	if (filters.page != null) params.set("page", String(filters.page));
	if (filters.size != null) params.set("size", String(filters.size));
	const query = params.toString();
	return query ? `?${query}` : "";
}

// ---- the caller's own sessions ----

export function listMySessions(): Promise<SessionResponse[]> {
	return api.get<SessionResponse[]>("/api/v1/me/sessions");
}

/** Revoking the current session acts as a logout - the caller must then clear the local session. */
export function revokeMySession(id: number): Promise<AckResponse> {
	return api.delete<AckResponse>(`/api/v1/me/sessions/${id}`);
}

export function signOutOtherSessions(): Promise<AckResponse> {
	return api.post<AckResponse>("/api/v1/me/sessions/sign-out-others");
}

export function getMyLoginHistory(page = 0, size = 10): Promise<PageResponse<LoginEventResponse>> {
	return api.get<PageResponse<LoginEventResponse>>(`/api/v1/me/login-history${buildQuery({ page, size })}`);
}

// ---- admin (MEMBERSHIP_VIEW / MEMBERSHIP_MANAGE) ----

export function listUserSessions(userId: number): Promise<SessionResponse[]> {
	return api.get<SessionResponse[]>(`/api/v1/users/${userId}/sessions`);
}

export function revokeUserSession(userId: number, sessionId: number): Promise<AckResponse> {
	return api.delete<AckResponse>(`/api/v1/users/${userId}/sessions/${sessionId}`);
}

export function revokeAllUserSessions(userId: number): Promise<AckResponse> {
	return api.post<AckResponse>(`/api/v1/users/${userId}/sessions/revoke-all`);
}

export function getUserLoginHistory(userId: number, page = 0, size = 10): Promise<PageResponse<LoginEventResponse>> {
	return api.get<PageResponse<LoginEventResponse>>(`/api/v1/users/${userId}/login-history${buildQuery({ page, size })}`);
}

export function getLoginHistory(filters: LoginHistoryFilters): Promise<PageResponse<LoginEventResponse>> {
	return api.get<PageResponse<LoginEventResponse>>(`/api/v1/login-history${buildQuery(filters)}`);
}
