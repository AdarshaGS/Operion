import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { SessionResponse } from "../api/sessions";
import { describeUserAgent, formatDateTime } from "./sessionFormat";

/** Active sign-ins: device, IP, when it started and was last used. A per-row Revoke button
 * appears only when `onRevoke` is given, so read-only viewers get the same table minus the action. */
export function SessionsTable({
	sessions,
	onRevoke,
	revokingId = null,
}: {
	sessions: SessionResponse[];
	onRevoke?: (session: SessionResponse) => void;
	revokingId?: number | null;
}) {
	return (
		<TableContainer>
			<Table size="small">
				<TableHead>
					<TableRow>
						<TableCell>Device</TableCell>
						<TableCell>IP address</TableCell>
						<TableCell>Signed in</TableCell>
						<TableCell>Last active</TableCell>
						{onRevoke && <TableCell align="right" />}
					</TableRow>
				</TableHead>
				<TableBody>
					{sessions.map((session) => (
						<TableRow key={session.id}>
							<TableCell>
								<Tooltip title={session.userAgent ?? "No user agent recorded"}>
									<span>{describeUserAgent(session.userAgent)}</span>
								</Tooltip>
								{session.current && <Chip label="This device" size="small" color="primary" sx={{ ml: 1 }} />}
							</TableCell>
							<TableCell>{session.ipAddress ?? "—"}</TableCell>
							<TableCell>{formatDateTime(session.createdAt)}</TableCell>
							<TableCell>{formatDateTime(session.lastSeenAt)}</TableCell>
							{onRevoke && (
								<TableCell align="right">
									<Button size="small" color="error" disabled={revokingId === session.id} onClick={() => onRevoke(session)}>
										Revoke
									</Button>
								</TableCell>
							)}
						</TableRow>
					))}
					{sessions.length === 0 && (
						<TableRow>
							<TableCell colSpan={onRevoke ? 5 : 4}>
								<Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
									No active sessions.
								</Typography>
							</TableCell>
						</TableRow>
					)}
				</TableBody>
			</Table>
		</TableContainer>
	);
}
