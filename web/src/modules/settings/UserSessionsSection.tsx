import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { LoginHistoryTable } from "../../components/LoginHistoryTable";
import { SessionsTable } from "../../components/SessionsTable";
import { ApiError } from "../../api/client";
import {
	getUserLoginHistory,
	listUserSessions,
	revokeAllUserSessions,
	revokeUserSession,
	type LoginEventResponse,
	type SessionResponse,
} from "../../api/sessions";

const HISTORY_PAGE_SIZE = 10;

type Pending = { kind: "revoke"; session: SessionResponse } | { kind: "all" } | null;

/** One user's active sessions and sign-in history. Visible with MEMBERSHIP_VIEW; Revoke and
 * "Sign out everywhere" need MEMBERSHIP_MANAGE. The backend refuses a non-Owner revoking an Owner (403) - its message is shown. */
export function UserSessionsSection({ userId }: { userId: number }) {
	const canManage = useCan("MEMBERSHIP_MANAGE");
	const [sessions, setSessions] = useState<SessionResponse[]>([]);
	const [events, setEvents] = useState<LoginEventResponse[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<Pending>(null);
	const [busy, setBusy] = useState(false);

	const loadSessions = useCallback(() => {
		listUserSessions(userId)
			.then(setSessions)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load sessions"));
	}, [userId]);

	useEffect(loadSessions, [loadSessions]);

	useEffect(() => {
		getUserLoginHistory(userId, page, HISTORY_PAGE_SIZE)
			.then((result) => {
				setEvents(result.content);
				setTotal(result.totalElements);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load sign-in history"));
	}, [userId, page]);

	async function confirm() {
		if (!pending) return;
		setBusy(true);
		setError(null);
		try {
			if (pending.kind === "all") await revokeAllUserSessions(userId);
			else await revokeUserSession(userId, pending.session.id);
			loadSessions();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to sign the user out");
		} finally {
			setPending(null);
			setBusy(false);
		}
	}

	return (
		<>
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<Typography variant="h6">Sessions &amp; sign-ins</Typography>
						<Can anyOf={["MEMBERSHIP_MANAGE"]}>
							<Button size="small" color="error" disabled={sessions.length === 0} onClick={() => setPending({ kind: "all" })}>
								Sign out everywhere
							</Button>
						</Can>
					</Box>
					{error && <Alert severity="error">{error}</Alert>}
					<Typography variant="subtitle2">Active sessions</Typography>
					<SessionsTable sessions={sessions} onRevoke={canManage ? (session) => setPending({ kind: "revoke", session }) : undefined} />
					<Typography variant="subtitle2">Sign-in history</Typography>
					<LoginHistoryTable events={events} page={page} pageSize={HISTORY_PAGE_SIZE} totalElements={total} onPageChange={setPage} />
				</Stack>
			</Paper>

			<ConfirmDialog
				open={pending !== null}
				title={pending?.kind === "all" ? "Sign out everywhere?" : "Revoke this session?"}
				message={
					pending?.kind === "all"
						? "Every session of this user will be ended on all devices. They will need to sign in again."
						: "That device will be signed out and will need to sign in again."
				}
				confirmLabel={pending?.kind === "all" ? "Sign out everywhere" : "Revoke"}
				busy={busy}
				onConfirm={confirm}
				onClose={() => setPending(null)}
			/>
		</>
	);
}
