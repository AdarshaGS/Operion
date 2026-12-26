import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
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
import { ApiError } from "../../api/client";
import { listTimetableConflicts, type TimetableConflictResponse } from "../../api/timetable";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";

const TYPE_LABELS: Record<string, string> = {
	TEACHER_DOUBLE_BOOKED: "Teacher double-booked",
	ROOM_DOUBLE_BOOKED: "Room double-booked",
	TEACHER_NOT_ASSIGNED: "Teacher not assigned",
	TEACHER_UNAVAILABLE: "Teacher unavailable",
	WORKLOAD_EXCEEDED_DAY: "Daily workload exceeded",
	WORKLOAD_EXCEEDED_WEEK: "Weekly workload exceeded",
	QUOTA_EXCEEDED: "Quota exceeded",
	QUOTA_SHORTFALL: "Quota shortfall",
	MIN_GAP_VIOLATED: "Minimum gap violated",
	INACTIVE_ROOM: "Inactive room",
	SUBSTITUTE_CLASH: "Substitute clash",
	WEEKLY_OFF: "Scheduled on a weekly off day",
};

const typeLabel = (type: string) => TYPE_LABELS[type] ?? type;

/** Read-only audit of the timetable: everything the save-time rules would reject today, errors first. */
export function ConflictsPanel() {
	const [rows, setRows] = useState<TimetableConflictResponse[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [typeFilter, setTypeFilter] = useState("");
	const [sectionFilter, setSectionFilter] = useState("");
	// Follows the top-bar academic year; null falls back to the current year on the server.
	const academicYearId = useSelectedAcademicYearId();

	useEffect(() => {
		let cancelled = false;
		setRows(null);
		setError(null);
		listTimetableConflicts(academicYearId ?? undefined)
			.then((data) => !cancelled && setRows(data))
			.catch((e) => !cancelled && setError(e instanceof ApiError ? e.message : "Could not load timetable conflicts"));
		return () => {
			cancelled = true;
		};
	}, [academicYearId]);

	const types = useMemo(() => [...new Set((rows ?? []).map((r) => r.type))], [rows]);
	const sections = useMemo(() => [...new Set((rows ?? []).map((r) => r.sectionName).filter((s): s is string => !!s))].sort(), [rows]);
	const filtered = (rows ?? []).filter((r) => (!typeFilter || r.type === typeFilter) && (!sectionFilter || r.sectionName === sectionFilter));

	if (error) return <Alert severity="error">{error}</Alert>;
	if (rows === null) return <CircularProgress size={24} aria-label="Loading conflicts" />;

	return (
		<Stack spacing={2}>
			<Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap" }}>
				<Typography variant="h6">Conflicts</Typography>
				<Chip label={rows.length} color={rows.length ? "error" : "default"} size="small" aria-label={`${rows.length} conflicts`} />
				<TextField select size="small" label="Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} sx={{ minWidth: 220 }}>
					<MenuItem value="">All types</MenuItem>
					{types.map((t) => (
						<MenuItem key={t} value={t}>{typeLabel(t)}</MenuItem>
					))}
				</TextField>
				<TextField select size="small" label="Section" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} sx={{ minWidth: 180 }}>
					<MenuItem value="">All sections</MenuItem>
					{sections.map((s) => (
						<MenuItem key={s} value={s}>{s}</MenuItem>
					))}
				</TextField>
			</Stack>

			{filtered.length === 0 ? (
				<Typography color="text.secondary">No conflicts found</Typography>
			) : (
				(["ERROR", "WARNING"] as const).map((severity) => {
					const group = filtered.filter((r) => r.severity === severity);
					if (group.length === 0) return null;
					return (
						<Stack key={severity} spacing={1}>
							<Typography variant="subtitle1" color={severity === "ERROR" ? "error" : "warning.main"}>
								{severity === "ERROR" ? "Errors" : "Warnings"} ({group.length})
							</Typography>
							<TableContainer component={Paper} variant="outlined">
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Type</TableCell>
											<TableCell>Section</TableCell>
											<TableCell>Day / period</TableCell>
											<TableCell>Teacher</TableCell>
											<TableCell>Room</TableCell>
											<TableCell>Details</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{group.map((r, i) => (
											<TableRow key={`${r.type}-${r.sectionId}-${r.dayOfWeek}-${r.periodId}-${r.teacherId}-${i}`}>
												<TableCell>{typeLabel(r.type)}</TableCell>
												<TableCell>{r.sectionName ?? "-"}</TableCell>
												<TableCell>{[r.dayOfWeek, r.periodLabel].filter(Boolean).join(" ") || "-"}</TableCell>
												<TableCell>{r.teacherName ?? "-"}</TableCell>
												<TableCell>{r.roomName ?? "-"}</TableCell>
												<TableCell>{r.message}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						</Stack>
					);
				})
			)}
		</Stack>
	);
}
