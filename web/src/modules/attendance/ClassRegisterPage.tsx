import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useLocation, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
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
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import {
	type AttendanceCorrectionResponse,
	type AttendanceRegisterResponse,
	type StudentAttendanceResponse,
	correctAttendance,
	getCorrections,
	getRegister,
	lockRegister,
	markAttendance,
	submitRegister,
	unlockRegister,
} from "../../api/attendance";
import { getAttendanceOverview } from "../../api/attendanceOverview";
import { ApiError } from "../../api/client";
import { type StudentEnrollmentResponse, listSectionEnrollments } from "../../api/enrollments";
import { type PersonResponse, listPersons } from "../../api/persons";
import { listStudents, type StudentResponse } from "../../api/students";
import { useAuth } from "../../auth/AuthContext";
import { colors } from "../../theme";
import { useMarkableSections } from "./useMarkableSections";
import { setSelectedDate, useSelectedDate } from "../../layout/selectedDate";

const STATUS_OPTIONS = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "LEAVE"];

function todayIso(): string {
	const now = new Date();
	return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function shiftDate(iso: string, days: number): string {
	const [year, month, day] = iso.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function markedTooltip(entry: StudentAttendanceResponse): string {
	const marked = `Marked by user #${entry.markedBy ?? "—"} on ${new Date(entry.markedAt).toLocaleString()}`;
	if (!entry.correctedAt) return marked;
	return `${marked} · Last corrected by user #${entry.correctedBy ?? "—"} on ${new Date(entry.correctedAt).toLocaleString()}`;
}

interface DraftRow {
	enrollmentId: number;
	status: string;
	excused: boolean;
	remarks: string;
}

/** One section's attendance register for a day, opened from the Overview. Loads straight away - no pickers, no Load
 * button. The section comes from the route, the date from `?date=` (default today); prev/next day just change the URL. */
export function ClassRegisterPage() {
	const navigate = useNavigate();
	const location = useLocation();
	const params = useParams();
	const [searchParams, setSearchParams] = useSearchParams();
	const sectionId = Number(params.sectionId);
	const date = searchParams.get("date") || todayIso();
	const { hasPermission } = useAuth();
	const { markable, canMarkSection } = useMarkableSections();
	const canCorrect = hasPermission("ATTENDANCE_CORRECT");
	const canLock = hasPermission("ATTENDANCE_LOCK");
	const canUnlock = hasPermission("ATTENDANCE_UNLOCK");
	const canMark = canMarkSection(String(sectionId));

	// The Overview passes the label along; opened directly (bookmark/refresh) it is looked up from the overview rows.
	const [title, setTitle] = useState<string>((location.state as { label?: string } | null)?.label ?? `Section #${sectionId}`);

	// Kept in state so both the fresh-marking table and the existing-register table can resolve enrollmentId -> person name.
	const [enrollments, setEnrollments] = useState<StudentEnrollmentResponse[]>([]);
	const [students, setStudents] = useState<StudentResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);

	const [loaded, setLoaded] = useState(false);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [register, setRegister] = useState<AttendanceRegisterResponse | null>(null);
	const [draftRows, setDraftRows] = useState<DraftRow[] | null>(null);
	const [corrections, setCorrections] = useState<Map<number, AttendanceCorrectionResponse[]>>(new Map());
	const [correctingId, setCorrectingId] = useState<number | null>(null);
	const [originalStatus, setOriginalStatus] = useState("PRESENT");
	const [correctStatus, setCorrectStatus] = useState("PRESENT");
	const [correctReason, setCorrectReason] = useState("");

	useEffect(() => {
		if ((location.state as { label?: string } | null)?.label) return;
		getAttendanceOverview(date)
			.then((overview) => {
				const row = overview.classes.find((c) => c.sectionId === sectionId);
				if (row) setTitle(row.classLabel);
			})
			.catch(() => {});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sectionId]);

	useEffect(() => {
		load();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [sectionId, date]);

	function goToDate(next: string) {
		setSearchParams({ date: next }, { replace: true, state: location.state });
	}

	// The URL date and the top-bar date stay in step: opening a register (or its prev/next) moves the top bar,
	// and picking a day in the top bar moves the register.
	useEffect(() => {
		setSelectedDate(date);
	}, [date]);
	const topBarDate = useSelectedDate();
	const previousTopBarDate = useRef(topBarDate);
	useEffect(() => {
		if (previousTopBarDate.current === topBarDate) return;
		previousTopBarDate.current = topBarDate;
		if (topBarDate !== date) goToDate(topBarDate);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [topBarDate]);

	function enrollmentStudentName(enrollmentId: number): string {
		const enrollment = enrollments.find((e) => e.id === enrollmentId);
		if (!enrollment) return `Enrollment #${enrollmentId}`;
		const student = students.find((s) => s.id === enrollment.studentId);
		if (!student) return `Student #${enrollment.studentId}`;
		const person = persons.find((p) => p.id === student.personId);
		return person ? `${person.firstName} ${person.lastName}` : `Student #${student.id}`;
	}

	/** Shows a register together with the correction trail of every entry that was ever corrected. */
	async function showRegister(next: AttendanceRegisterResponse | null) {
		setRegister(next);
		const corrected = (next?.entries ?? []).filter((entry) => entry.correctedAt);
		const trails = await Promise.all(corrected.map((entry) => getCorrections(entry.id).catch(() => [])));
		setCorrections(new Map(corrected.map((entry, i) => [entry.id, trails[i]])));
	}

	async function load() {
		setLoading(true);
		setError(null);
		setLoaded(false);
		setRegister(null);
		setCorrections(new Map());
		setDraftRows(null);
		try {
			const [enrollmentList, studentList, personList] = await Promise.all([
				listSectionEnrollments(sectionId),
				students.length ? Promise.resolve(students) : listStudents(),
				persons.length ? Promise.resolve(persons) : listPersons(),
			]);
			setEnrollments(enrollmentList);
			setStudents(studentList);
			setPersons(personList);

			const existing = await getRegister(sectionId, date);
			if (existing) {
				await showRegister(existing);
			} else {
				setDraftRows(enrollmentList.map((enrollment) => ({ enrollmentId: enrollment.id, status: "PRESENT", excused: false, remarks: "" })));
			}
			setLoaded(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to load attendance");
		} finally {
			setLoading(false);
		}
	}

	function updateDraftRow(enrollmentId: number, patch: Partial<DraftRow>) {
		setDraftRows((rows) => (rows ? rows.map((row) => (row.enrollmentId === enrollmentId ? { ...row, ...patch } : row)) : rows));
	}

	function handleMarkAllPresent() {
		setDraftRows((rows) => (rows ? rows.map((row) => ({ ...row, status: "PRESENT" })) : rows));
	}

	function rollNumberFor(enrollmentId: number): number | null {
		return enrollments.find((e) => e.id === enrollmentId)?.rollNumber ?? null;
	}

	async function handleSubmitMarks() {
		if (!draftRows) return;
		setLoading(true);
		setError(null);
		try {
			const result = await markAttendance(sectionId, {
				attendanceDate: date,
				marks: draftRows.map((row) => ({
					studentEnrollmentId: row.enrollmentId,
					status: row.status,
					excused: row.excused,
					remarks: row.remarks || null,
				})),
			});
			await showRegister(result);
			setDraftRows(null);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to mark attendance");
		} finally {
			setLoading(false);
		}
	}

	async function handleSubmitRegister() {
		if (!register) return;
		setLoading(true);
		try {
			setRegister(await submitRegister(register.register.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to submit register");
		} finally {
			setLoading(false);
		}
	}

	async function handleLockRegister() {
		if (!register) return;
		setLoading(true);
		try {
			setRegister(await lockRegister(register.register.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to lock register");
		} finally {
			setLoading(false);
		}
	}

	async function handleUnlockRegister() {
		if (!register) return;
		setLoading(true);
		try {
			setRegister(await unlockRegister(register.register.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to unlock register");
		} finally {
			setLoading(false);
		}
	}

	async function handleCorrect() {
		if (correctingId === null) return;
		setLoading(true);
		try {
			await correctAttendance(correctingId, correctStatus, correctReason);
			await showRegister(await getRegister(sectionId, date));
			setCorrectingId(null);
			setCorrectReason("");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to correct attendance");
		} finally {
			setLoading(false);
		}
	}

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
				<IconButton aria-label="Back to attendance overview" onClick={() => navigate("/attendance")}>
					<ArrowBackIcon />
				</IconButton>
				<Box sx={{ flexGrow: 1 }}>
					<Typography variant="h4" sx={{ fontWeight: 800, color: colors.ink }}>
						{title}
					</Typography>
					<Typography variant="body2" sx={{ color: colors.inkSoft }}>
						Class register
					</Typography>
				</Box>
				<Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
					<IconButton aria-label="Previous day" disabled={loading} onClick={() => goToDate(shiftDate(date, -1))}>
						<ChevronLeftIcon />
					</IconButton>
					<TextField
						size="small"
						label="Date"
						type="date"
						value={date}
						onChange={(e) => e.target.value && goToDate(e.target.value)}
						slotProps={{ inputLabel: { shrink: true } }}
					/>
					<IconButton aria-label="Next day" disabled={loading} onClick={() => goToDate(shiftDate(date, 1))}>
						<ChevronRightIcon />
					</IconButton>
				</Stack>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}

			{loading && (
				<Box sx={{ display: "flex", justifyContent: "center", p: 2 }}>
					<CircularProgress />
				</Box>
			)}

			{loaded && draftRows && !canMark && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Typography variant="h6">Register — {date}</Typography>
						<Alert severity="info">No attendance has been marked for this day.</Alert>
						{markable?.scope === "OWN" && (
							<Alert severity="warning">Only this section's class teacher can mark its attendance.</Alert>
						)}
					</Stack>
				</Paper>
			)}

			{loaded && draftRows && canMark && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Mark attendance — {date}</Typography>
							<Stack direction="row" spacing={1}>
								<Button onClick={handleMarkAllPresent} disabled={loading || draftRows.length === 0}>
									Mark all present
								</Button>
								<Button variant="contained" onClick={handleSubmitMarks} disabled={loading || draftRows.length === 0}>
									Submit marks
								</Button>
							</Stack>
						</Box>

						{draftRows.length === 0 && <Alert severity="info">No currently-enrolled students in this section.</Alert>}

						{draftRows.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Roll #</TableCell>
											<TableCell>Student</TableCell>
											<TableCell>Status</TableCell>
											<TableCell>Excused</TableCell>
											<TableCell>Remarks</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{draftRows.map((row) => (
											<TableRow key={row.enrollmentId}>
												<TableCell>{rollNumberFor(row.enrollmentId) ?? "—"}</TableCell>
												<TableCell>{enrollmentStudentName(row.enrollmentId)}</TableCell>
												<TableCell>
													<TextField
														select
														size="small"
														value={row.status}
														onChange={(e) => updateDraftRow(row.enrollmentId, { status: e.target.value })}
														sx={{ minWidth: 130 }}
													>
														{STATUS_OPTIONS.map((status) => (
															<MenuItem key={status} value={status}>
																{status}
															</MenuItem>
														))}
													</TextField>
												</TableCell>
												<TableCell>
													<Checkbox
														checked={row.excused}
														onChange={(e) => updateDraftRow(row.enrollmentId, { excused: e.target.checked })}
													/>
												</TableCell>
												<TableCell>
													<TextField
														size="small"
														value={row.remarks}
														onChange={(e) => updateDraftRow(row.enrollmentId, { remarks: e.target.value })}
													/>
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Stack>
				</Paper>
			)}

			{loaded && register && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Register — {register.register.attendanceDate}</Typography>
							<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
								<Chip label={register.register.registerStatus} size="small" />
								{register.register.registerStatus === "DRAFT" && canMark && (
									<Button size="small" variant="contained" onClick={handleSubmitRegister} disabled={loading}>
										Submit
									</Button>
								)}
								{register.register.registerStatus === "SUBMITTED" && canLock && (
									<Button size="small" variant="contained" onClick={handleLockRegister} disabled={loading}>
										Lock
									</Button>
								)}
								{register.register.registerStatus === "LOCKED" && canUnlock && (
									<Button size="small" variant="outlined" onClick={handleUnlockRegister} disabled={loading}>
										Unlock
									</Button>
								)}
							</Stack>
						</Box>

						<Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
							{STATUS_OPTIONS.map((status) => {
								const count = register.entries.filter((entry) => entry.attendanceStatus === status).length;
								return count > 0 ? <Chip key={status} label={`${status}: ${count}`} size="small" variant="outlined" /> : null;
							})}
							<Chip label={`Total: ${register.entries.length}`} size="small" />
						</Stack>

						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Student</TableCell>
										<TableCell>Status</TableCell>
										<TableCell>Excused</TableCell>
										<TableCell>Remarks</TableCell>
										<TableCell>Corrections</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{register.entries.map((entry) => (
										<TableRow key={entry.id}>
											<TableCell>{enrollmentStudentName(entry.studentEnrollmentId)}</TableCell>
											<TableCell>
												<Tooltip title={markedTooltip(entry)}>
													<Chip label={entry.attendanceStatus} size="small" />
												</Tooltip>
											</TableCell>
											<TableCell>{entry.excused ? "Yes" : "No"}</TableCell>
											<TableCell>{entry.remarks ?? "—"}</TableCell>
											<TableCell>
												{(corrections.get(entry.id) ?? []).length === 0
													? "—"
													: corrections.get(entry.id)!.map((correction) => (
															<Typography key={correction.id} variant="body2">
																{correction.previousStatus} → {correction.newStatus}: {correction.reason}
																<Typography component="span" variant="caption" color="text.secondary">
																	{" "}
																	(user #{correction.correctedBy ?? "—"}, {new Date(correction.correctedAt).toLocaleString()})
																</Typography>
															</Typography>
														))}
											</TableCell>
											<TableCell>
												{register.register.registerStatus !== "LOCKED" && canCorrect && (
													<Button
														size="small"
														onClick={() => {
															setCorrectingId(entry.id);
															setOriginalStatus(entry.attendanceStatus);
															setCorrectStatus(entry.attendanceStatus);
															setCorrectReason("");
														}}
													>
														Correct
													</Button>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					</Stack>
				</Paper>
			)}

			<Dialog open={correctingId !== null} onClose={() => setCorrectingId(null)} fullWidth maxWidth="xs">
				<DialogTitle>Correct attendance</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="New status" value={correctStatus} onChange={(e) => setCorrectStatus(e.target.value)} fullWidth>
							{STATUS_OPTIONS.map((status) => (
								<MenuItem key={status} value={status}>
									{status}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Reason"
							value={correctReason}
							onChange={(e) => setCorrectReason(e.target.value)}
							required
							fullWidth
							multiline
							rows={2}
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setCorrectingId(null)}>Cancel</Button>
					<Button variant="contained" onClick={handleCorrect} disabled={!correctReason.trim() || correctStatus === originalStatus || loading}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
