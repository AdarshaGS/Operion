import Chip from "@mui/material/Chip";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { LoginEventResponse, LoginOutcome } from "../api/sessions";
import { describeUserAgent, formatDateTime, outcomeLabel } from "./sessionFormat";

/** Success is green; every failure is red, except a lockout which is the amber "watch this" case. */
function outcomeColor(outcome: LoginOutcome): "success" | "error" | "warning" {
	if (outcome === "SUCCESS") return "success";
	return outcome === "LOCKED_OUT" ? "warning" : "error";
}

/** Sign-in attempts, newest first. Pagination is server-side: the parent owns `page` and refetches on change. */
export function LoginHistoryTable({
	events,
	page,
	pageSize,
	totalElements,
	onPageChange,
}: {
	events: LoginEventResponse[];
	page: number;
	pageSize: number;
	totalElements: number;
	onPageChange: (page: number) => void;
}) {
	return (
		<>
			<TableContainer>
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>When</TableCell>
							<TableCell>Outcome</TableCell>
							<TableCell>Email</TableCell>
							<TableCell>IP address</TableCell>
							<TableCell>Device</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{events.map((event) => (
							<TableRow key={event.id}>
								<TableCell>{formatDateTime(event.createdAt)}</TableCell>
								<TableCell>
									<Chip label={outcomeLabel(event.outcome)} size="small" color={outcomeColor(event.outcome)} />
								</TableCell>
								<TableCell>{event.email ?? "—"}</TableCell>
								<TableCell>{event.ipAddress ?? "—"}</TableCell>
								<TableCell>
									<Tooltip title={event.userAgent ?? "No user agent recorded"}>
										<span>{describeUserAgent(event.userAgent)}</span>
									</Tooltip>
								</TableCell>
							</TableRow>
						))}
						{events.length === 0 && (
							<TableRow>
								<TableCell colSpan={5}>
									<Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
										No sign-in activity found.
									</Typography>
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</TableContainer>
			<TablePagination
				component="div"
				count={totalElements}
				page={page}
				onPageChange={(_, newPage) => onPageChange(newPage)}
				rowsPerPage={pageSize}
				rowsPerPageOptions={[pageSize]}
			/>
		</>
	);
}
