import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import {
	endStudentSuspension,
	listStudentSuspensions,
	recordStudentSuspension,
	suspensionLabel,
	type StudentSuspensionResponse,
	type SuspensionKind,
} from "../../api/studentSuspensions";

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

interface Props {
	studentId: number;
	/** Only an ACTIVE student can be suspended / put on leave. */
	canRecord: boolean;
	/** Reports the record covering today (or null) so the page can show a badge by the name. */
	onActiveChange?: (active: StudentSuspensionResponse | null) => void;
}

export function StudentSuspensionPanel({ studentId, canRecord, onActiveChange }: Props) {
	const [rows, setRows] = useState<StudentSuspensionResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	const [kind, setKind] = useState<SuspensionKind>("SUSPENSION");
	const [fromDate, setFromDate] = useState(today());
	const [toDate, setToDate] = useState("");
	const [reason, setReason] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);

	function refresh() {
		listStudentSuspensions(studentId)
			.then((list) => {
				setRows(list);
				onActiveChange?.(list.find((r) => r.activeToday) ?? null);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load suspension history"));
	}

	// eslint-disable-next-line react-hooks/exhaustive-deps
	useEffect(refresh, [studentId]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setFormError(null);
		setSubmitting(true);
		try {
			await recordStudentSuspension(studentId, { kind, fromDate, toDate: toDate || null, reason });
			setOpen(false);
			setReason("");
			setToDate("");
			refresh();
		} catch (err) {
			setFormError(err instanceof ApiError ? err.message : "Failed to record");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleEnd(row: StudentSuspensionResponse) {
		setError(null);
		try {
			await endStudentSuspension(studentId, row.id, today() < row.fromDate ? row.fromDate : today());
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to end");
		}
	}

	const needsEnd = kind === "SUSPENSION";

	return (
		<Paper sx={{ p: 2 }}>
			<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}>
				<Typography variant="h6" component="h2">
					Suspension / leave
				</Typography>
				<Can anyOf={["STUDENT_SUSPEND"]}>
					{canRecord && (
						<Button size="small" variant="outlined" onClick={() => setOpen(true)}>
							Record suspension/leave
						</Button>
					)}
				</Can>
			</Stack>
			{error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
			{rows.length === 0 ? (
				<Typography variant="body2" color="text.secondary">No suspensions or long leave recorded.</Typography>
			) : (
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Type</TableCell>
							<TableCell>From</TableCell>
							<TableCell>To</TableCell>
							<TableCell>Reason</TableCell>
							<TableCell>Status</TableCell>
							<TableCell />
						</TableRow>
					</TableHead>
					<TableBody>
						{rows.map((r) => (
							<TableRow key={r.id}>
								<TableCell>{r.kind === "SUSPENSION" ? "Suspension" : "Long leave"}</TableCell>
								<TableCell>{r.fromDate}</TableCell>
								<TableCell>{r.endedOn ?? r.toDate ?? "Open-ended"}</TableCell>
								<TableCell>{r.reason}</TableCell>
								<TableCell>
									{r.activeToday ? <Chip size="small" color="warning" label={suspensionLabel(r.kind)} /> : r.endedOn ? "Ended early" : "-"}
								</TableCell>
								<TableCell align="right">
									{r.activeToday && !r.endedOn && (
										<Can anyOf={["STUDENT_SUSPEND"]}>
											<Button size="small" onClick={() => handleEnd(r)}>End early</Button>
										</Can>
									)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			)}

			<Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
				<form onSubmit={handleSubmit}>
					<DialogTitle>Record suspension / leave</DialogTitle>
					<DialogContent>
						<Stack spacing={2} sx={{ mt: 1 }}>
							{formError && <Alert severity="error">{formError}</Alert>}
							<TextField select label="Type" value={kind} onChange={(e) => setKind(e.target.value as SuspensionKind)}>
								<MenuItem value="SUSPENSION">Suspension</MenuItem>
								<MenuItem value="LONG_LEAVE">Long leave (inactive)</MenuItem>
							</TextField>
							<TextField label="From" type="date" required value={fromDate} onChange={(e) => setFromDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
							<TextField
								label={needsEnd ? "To" : "To (optional)"}
								type="date"
								required={needsEnd}
								value={toDate}
								onChange={(e) => setToDate(e.target.value)}
								slotProps={{ inputLabel: { shrink: true } }}
							/>
							<TextField label="Reason" required multiline minRows={2} value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
						</Stack>
					</DialogContent>
					<DialogActions>
						<Button onClick={() => setOpen(false)}>Cancel</Button>
						<Button type="submit" variant="contained" disabled={submitting || !reason.trim()}>Save</Button>
					</DialogActions>
				</form>
			</Dialog>
		</Paper>
	);
}
