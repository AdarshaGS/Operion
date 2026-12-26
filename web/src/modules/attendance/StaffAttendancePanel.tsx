import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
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
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
	type AttendanceDayStatus,
	type StaffRosterRow,
	checkOutStaff,
	getAttendanceDayStatus,
	getStaffRoster,
	markStaffAttendanceBulk,
} from "../../api/attendance";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { formatSelectedDate, useSelectedDate } from "../../layout/selectedDate";
import { useSelectedCampusId } from "../../layout/selectedCampus";

const STATUS_OPTIONS = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "LEAVE"];

interface DraftRow {
	status: string;
	checkInTime: string;
	remarks: string;
}

const EMPTY_DRAFT: DraftRow = { status: "PRESENT", checkInTime: "", remarks: "" };

/** Combines the register date with an HH:MM picked in the browser's time zone into an ISO instant. */
function toInstant(date: string, time: string): string {
	return new Date(`${date}T${time}`).toISOString();
}

function formatTime(instant: string | null): string {
	return instant ? new Date(instant).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
}

/** Teaching-staff register for the top-bar campus, academic year and date (ATT-13/14). Marking needs STAFF_ATTENDANCE_MARK. */
export function StaffAttendancePanel() {
	const { hasPermission } = useAuth();
	const canMark = hasPermission("STAFF_ATTENDANCE_MARK");
	const campusId = useSelectedCampusId();
	const academicYearId = useSelectedAcademicYearId();

	const date = useSelectedDate(); // the top-bar date
	const [roster, setRoster] = useState<StaffRosterRow[] | null>(null);
	const [dayStatus, setDayStatus] = useState<AttendanceDayStatus | null>(null);
	const [drafts, setDrafts] = useState<Record<number, DraftRow>>({});
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [checkOutTarget, setCheckOutTarget] = useState<StaffRosterRow | null>(null);
	const [checkOutTime, setCheckOutTime] = useState("");
	const [checkOutError, setCheckOutError] = useState<string | null>(null);

	const load = useCallback(async () => {
		if (campusId === null || academicYearId === null) {
			setRoster(null);
			setDayStatus(null);
			return;
		}
		setLoading(true);
		setError(null);
		try {
			const [rows, status] = await Promise.all([
				getStaffRoster(campusId, academicYearId, date),
				getAttendanceDayStatus(campusId, date),
			]);
			setRoster(rows);
			setDayStatus(status);
			setDrafts({});
		} catch (err) {
			setRoster(null);
			setDayStatus(null);
			setError(err instanceof ApiError ? err.message : "Failed to load staff attendance");
		} finally {
			setLoading(false);
		}
	}, [campusId, academicYearId, date]);

	useEffect(() => {
		void load();
	}, [load]);

	const draftOf = (personId: number): DraftRow => drafts[personId] ?? EMPTY_DRAFT;

	function updateDraft(personId: number, patch: Partial<DraftRow>) {
		setDrafts((prev) => ({ ...prev, [personId]: { ...(prev[personId] ?? EMPTY_DRAFT), ...patch } }));
	}

	const unmarked = (roster ?? []).filter((row) => row.attendance === null);
	/** Holidays and weekly offs can't be marked; the backend refuses them too. */
	const offDay = dayStatus !== null && !dayStatus.working;
	const canMarkToday = canMark && !offDay;

	function markAllPresent() {
		setDrafts((prev) => {
			const next = { ...prev };
			for (const row of unmarked) next[row.personId] = { ...(prev[row.personId] ?? EMPTY_DRAFT), status: "PRESENT" };
			return next;
		});
	}

	async function handleSave() {
		if (campusId === null || unmarked.length === 0) return;
		setSaving(true);
		setError(null);
		try {
			await markStaffAttendanceBulk({
				campusId,
				attendanceDate: date,
				marks: unmarked.map((row) => {
					const draft = draftOf(row.personId);
					return {
						personId: row.personId,
						status: draft.status,
						checkInTime: draft.checkInTime ? toInstant(date, draft.checkInTime) : null,
						remarks: draft.remarks || null,
					};
				}),
			});
			await load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save staff attendance");
		} finally {
			setSaving(false);
		}
	}

	async function handleCheckOut() {
		if (!checkOutTarget?.attendance) return;
		setCheckOutError(null);
		try {
			await checkOutStaff(checkOutTarget.attendance.id, toInstant(date, checkOutTime));
			setCheckOutTarget(null);
			await load();
		} catch (err) {
			setCheckOutError(err instanceof ApiError ? err.message : "Failed to check out");
		}
	}

	return (
		<Stack spacing={3}>

			{campusId === null && <Alert severity="info">Pick a campus in the top bar to take staff attendance.</Alert>}
			{campusId !== null && academicYearId === null && (
				<Alert severity="info">Pick an academic year in the top bar to take staff attendance.</Alert>
			)}
			{error && <Alert severity="error">{error}</Alert>}

			{campusId !== null && academicYearId !== null && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Teaching staff — {formatSelectedDate(date)}</Typography>
							{canMarkToday && unmarked.length > 0 && (
								<Button size="small" variant="outlined" onClick={markAllPresent}>
									Mark all present
								</Button>
							)}
						</Box>
						{offDay && dayStatus && (
							<Alert severity="warning">
								Attendance can't be taken on {date}:{" "}
								{dayStatus.kind === "HOLIDAY" ? `it is a holiday (${dayStatus.label})` : "it is a weekly off"}.
							</Alert>
						)}
						{roster?.length === 0 && (
							<Alert severity="info">
								No teaching staff for this campus and academic year. Staff appear here once assigned to teach a section.
							</Alert>
						)}
						{roster && roster.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Staff</TableCell>
											<TableCell>Code</TableCell>
											<TableCell>Designation</TableCell>
											<TableCell>Status</TableCell>
											<TableCell>Check-in</TableCell>
											<TableCell>Check-out</TableCell>
											<TableCell>Remarks</TableCell>
											<TableCell />
										</TableRow>
									</TableHead>
									<TableBody>
										{roster.map((row) => {
											const marked = row.attendance;
											const draft = draftOf(row.personId);
											const editable = canMarkToday && marked === null;
											return (
												<TableRow key={row.personId}>
													<TableCell>{row.name}</TableCell>
													<TableCell>{row.employeeCode}</TableCell>
													<TableCell>{row.designation}</TableCell>
													<TableCell>
														{marked ? (
															<Chip label={marked.attendanceStatus} size="small" />
														) : editable ? (
															<TextField
																select
																size="small"
																value={draft.status}
																onChange={(e) => updateDraft(row.personId, { status: e.target.value })}
																slotProps={{ htmlInput: { "aria-label": `Status for ${row.name}` } }}
															>
																{STATUS_OPTIONS.map((status) => (
																	<MenuItem key={status} value={status}>
																		{status}
																	</MenuItem>
																))}
															</TextField>
														) : (
															"Not marked"
														)}
													</TableCell>
													<TableCell>
														{marked ? (
															formatTime(marked.checkInTime)
														) : editable ? (
															<TextField
																size="small"
																type="time"
																value={draft.checkInTime}
																onChange={(e) => updateDraft(row.personId, { checkInTime: e.target.value })}
																slotProps={{ htmlInput: { "aria-label": `Check-in time for ${row.name}` } }}
															/>
														) : (
															"—"
														)}
													</TableCell>
													<TableCell>{marked ? formatTime(marked.checkOutTime) : "—"}</TableCell>
													<TableCell>
														{marked ? (
															(marked.remarks ?? "—")
														) : editable ? (
															<TextField
																size="small"
																value={draft.remarks}
																onChange={(e) => updateDraft(row.personId, { remarks: e.target.value })}
																slotProps={{ htmlInput: { "aria-label": `Remarks for ${row.name}` } }}
															/>
														) : (
															"—"
														)}
													</TableCell>
													<TableCell>
														{canMark && marked && marked.checkInTime && !marked.checkOutTime && (
															<Button
																size="small"
																onClick={() => {
																	setCheckOutTarget(row);
																	setCheckOutTime("");
																	setCheckOutError(null);
																}}
															>
																Check out
															</Button>
														)}
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</Table>
							</TableContainer>
						)}
						{canMarkToday && unmarked.length > 0 && (
							<Box>
								<Button variant="contained" disabled={saving || loading} onClick={handleSave}>
									Save attendance
								</Button>
							</Box>
						)}
					</Stack>
				</Paper>
			)}

			<Dialog open={checkOutTarget !== null} onClose={() => setCheckOutTarget(null)} fullWidth maxWidth="xs">
				<DialogTitle>Check out {checkOutTarget?.name ?? ""}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{checkOutError && <Alert severity="error">{checkOutError}</Alert>}
						<TextField
							label="Check-out time"
							type="time"
							value={checkOutTime}
							onChange={(e) => setCheckOutTime(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setCheckOutTarget(null)}>Cancel</Button>
					<Button variant="contained" onClick={handleCheckOut} disabled={!checkOutTime}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
