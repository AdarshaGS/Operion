import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useAuth } from "../../auth/AuthContext";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { LoginHistoryTable } from "../../components/LoginHistoryTable";
import { SessionsTable } from "../../components/SessionsTable";
import { ApiError } from "../../api/client";
import {
	getMyLoginHistory,
	listMySessions,
	revokeMySession,
	signOutOtherSessions,
	type LoginEventResponse,
	type SessionResponse,
} from "../../api/sessions";

const HISTORY_PAGE_SIZE = 10;

type Pending = { kind: "revoke"; session: SessionResponse } | { kind: "others" } | null;

/** Own sessions, or own sign-in activity. Uses only /me endpoints, so it works for portal users too. */
export function SecuritySection({ view }: { view: "sessions" | "activity" }) {
	const { logout } = useAuth();
	const [sessions, setSessions] = useState<SessionResponse[]>([]);
	const [events, setEvents] = useState<LoginEventResponse[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [pending, setPending] = useState<Pending>(null);
	const [busy, setBusy] = useState(false);

	const loadSessions = useCallback(() => {
		listMySessions()
			.then(setSessions)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load sessions"));
	}, []);

	useEffect(() => {
		if (view === "sessions") loadSessions();
	}, [view, loadSessions]);

	useEffect(() => {
		if (view !== "activity") return;
		getMyLoginHistory(page, HISTORY_PAGE_SIZE)
			.then((result) => {
				setEvents(result.content);
				setTotal(result.totalElements);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load sign-in activity"));
	}, [view, page]);

	async function confirm() {
		if (!pending) return;
		setBusy(true);
		setError(null);
		try {
			if (pending.kind === "others") {
				await signOutOtherSessions();
				loadSessions();
			} else if (pending.session.current) {
				await revokeMySession(pending.session.id);
				await logout();
			} else {
				await revokeMySession(pending.session.id);
				loadSessions();
			}
			setPending(null);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to sign out");
			setPending(null);
		} finally {
			setBusy(false);
		}
	}

	const hasOthers = sessions.some((session) => !session.current);

	return (
		<>
			{view === "sessions" ? (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Where you're signed in</Typography>
							<Button size="small" color="error" disabled={!hasOthers} onClick={() => setPending({ kind: "others" })}>
								Sign out of all other devices
							</Button>
						</Box>
						{error && <Alert severity="error">{error}</Alert>}
						<SessionsTable sessions={sessions} onRevoke={(session) => setPending({ kind: "revoke", session })} />
					</Stack>
				</Paper>
			) : (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Typography variant="h6">Recent sign-in activity</Typography>
						{error && <Alert severity="error">{error}</Alert>}
						<LoginHistoryTable
							events={events}
							page={page}
							pageSize={HISTORY_PAGE_SIZE}
							totalElements={total}
							onPageChange={setPage}
						/>
					</Stack>
				</Paper>
			)}

			<ConfirmDialog
				open={pending !== null}
				title={pending?.kind === "others" ? "Sign out of all other devices?" : pending?.session.current ? "Sign out of this device?" : "Sign out this device?"}
				message={
					pending?.kind === "others"
						? "Every other device will be signed out and will need to sign in again. This device stays signed in."
						: pending?.session.current
							? "This is the device you're using now. You will be signed out immediately."
							: "That device will be signed out and will need to sign in again."
				}
				confirmLabel={pending?.kind === "revoke" && pending.session.current ? "Sign out" : "Revoke"}
				busy={busy}
				onConfirm={confirm}
				onClose={() => setPending(null)}
			/>
		</>
	);
}
