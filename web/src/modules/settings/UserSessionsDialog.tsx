import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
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

/** One user's active sessions and sign-in history in a dialog opened from the member page's actions menu. Offered with
 * MEMBERSHIP_VIEW; Revoke and "Sign out everywhere" need MEMBERSHIP_MANAGE. The backend refuses a non-Owner revoking an Owner
 * (403) - its message is shown. */
export function UserSessionsDialog({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: number }) {
	// The dialog unmounts its content when closed, so nothing is fetched until it opens and no old list (or late answer) survives a close.
	return (
		<Dialog open={open} onClose={onClose} fullWidth maxWidth="md" aria-labelledby="user-sessions-title">
			<UserSessions key={userId} userId={userId} onClose={onClose} />
		</Dialog>
	);
}

function UserSessions({ onClose, userId }: { onClose: () => void; userId: number }) {
	const canManage = useCan("MEMBERSHIP_MANAGE");
	const [sessions, setSessions] = useState<SessionResponse[]>([]);
	const [sessionsError, setSessionsError] = useState<string | null>(null);
	const [events, setEvents] = useState<LoginEventResponse[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(0);
	const [historyError, setHistoryError] = useState<string | null>(null);
	const [pending, setPending] = useState<Pending>(null);
	const [busy, setBusy] = useState(false);
	const sessionsRequest = useRef(0);

	const loadSessions = useCallback(() => {
		const mine = ++sessionsRequest.current;
		listUserSessions(userId)
			.then((result) => mine === sessionsRequest.current && setSessions(result))
			.catch((err) => mine === sessionsRequest.current && setSessionsError(err instanceof ApiError ? err.message : "Failed to load sessions"));
	}, [userId]);

	useEffect(loadSessions, [loadSessions]);

	useEffect(() => {
		let cancelled = false;
		setHistoryError(null);
		getUserLoginHistory(userId, page, HISTORY_PAGE_SIZE)
			.then((result) => {
				if (cancelled) return;
				setEvents(result.content);
				setTotal(result.totalElements);
			})
			.catch((err) => {
				if (cancelled) return;
				setEvents([]);
				setHistoryError(err instanceof ApiError ? err.message : "Failed to load sign-in history");
			});
		return () => {
			cancelled = true;
		};
	}, [userId, page]);

	async function confirm() {
		if (!pending) return;
		setBusy(true);
		setSessionsError(null);
		try {
			if (pending.kind === "all") await revokeAllUserSessions(userId);
			else await revokeUserSession(userId, pending.session.id);
			loadSessions();
		} catch (err) {
			setSessionsError(err instanceof ApiError ? err.message : "Failed to sign the user out");
		} finally {
			setPending(null);
			setBusy(false);
		}
	}

	return (
		<>
			<DialogTitle id="user-sessions-title">Sessions &amp; sign-ins</DialogTitle>
			<DialogContent>
				<Stack spacing={2}>
					{sessionsError && <Alert severity="error">{sessionsError}</Alert>}
					{historyError && <Alert severity="error">{historyError}</Alert>}
					<Typography variant="subtitle2">Active sessions</Typography>
					<SessionsTable sessions={sessions} onRevoke={canManage ? (session) => setPending({ kind: "revoke", session }) : undefined} />
					<Typography variant="subtitle2">Sign-in history</Typography>
					<LoginHistoryTable events={events} page={page} pageSize={HISTORY_PAGE_SIZE} totalElements={total} onPageChange={setPage} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Can anyOf={["MEMBERSHIP_MANAGE"]}>
					<Button color="error" disabled={sessions.length === 0} onClick={() => setPending({ kind: "all" })}>
						Sign out everywhere
					</Button>
				</Can>
				<Button onClick={onClose}>Close</Button>
			</DialogActions>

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
