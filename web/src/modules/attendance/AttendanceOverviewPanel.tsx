import { useEffect, useMemo, useState, type ReactNode } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlined";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import FilterListIcon from "@mui/icons-material/FilterList";
import GroupsIcon from "@mui/icons-material/Groups";
import LockIcon from "@mui/icons-material/Lock";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PersonOffIcon from "@mui/icons-material/PersonOff";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import ScheduleIcon from "@mui/icons-material/Schedule";
import BarChartIcon from "@mui/icons-material/BarChart";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RechartsTooltip, XAxis, YAxis } from "recharts";
import { ApiError } from "../../api/client";
import { getAttendanceOverview, lockSubmittedRegisters, submitDraftRegisters, type AttendanceActivity, type AttendanceClassRow, type AttendanceOverviewResponse } from "../../api/attendanceOverview";
import { useCan } from "../../auth/useCan";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import type { ActiveFilter } from "../../components/CompactFilterBar";
import { KpiTile, SectionCard } from "../../components/DashboardKit";
import { colors } from "../../theme";
import { useSelectedDate } from "../../layout/selectedDate";
import { useMarkableSections } from "./useMarkableSections";

export interface RegisterTarget {
	schoolClassId: number;
	sectionId: number;
	date: string;
	/** "Class - Section", shown as the register page title straight away. */
	label?: string;
}

/** Same green/amber/red bands the mock uses: 90+ healthy, 80-89 watch, below 80 needs attention. */
function rateColor(percent: number): string {
	return percent >= 90 ? colors.ok : percent >= 80 ? colors.warn : colors.bad;
}

function registers(count: number): string {
	return `${count} register${count === 1 ? "" : "s"}`;
}


const ACTIVITY_ICON: Record<AttendanceActivity["kind"], { icon: ReactNode; color: string; bg: string }> = {
	RECORDED: { icon: <CheckCircleIcon fontSize="small" />, color: colors.ok, bg: colors.tintGreen },
	PENDING: { icon: <ErrorOutlineIcon fontSize="small" />, color: colors.bad, bg: colors.tintPink },
	STAFF: { icon: <PeopleAltIcon fontSize="small" />, color: colors.accent, bg: colors.tintViolet },
};

interface Props {
	onOpenRegister: (target: RegisterTarget) => void;
}

/** Attendance overview tab - one day's picture across every section: enrolment, present/absent, which classes still owe a
 * register, a per-class table that opens the class register, a by-class chart and the day's activity. */
export function AttendanceOverviewPanel({ onOpenRegister }: Props) {
	const date = useSelectedDate(); // the top-bar date
	const [overview, setOverview] = useState<AttendanceOverviewResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [classId, setClassId] = useState("");
	const [sectionName, setSectionName] = useState("");
	const [status, setStatus] = useState("");
	const [page, setPage] = useState(0);
	// A new top-bar date starts the class table from its first page again.
	const [pageDate, setPageDate] = useState(date);
	if (pageDate !== date) {
		setPageDate(date);
		setPage(0);
	}
	const [rowsPerPage, setRowsPerPage] = useState(10);

	const campusId = useSelectedCampusId();
	const academicYearId = useSelectedAcademicYearId();
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
	const [confirming, setConfirming] = useState<"submit" | "lock" | null>(null);
	const [saving, setSaving] = useState(false);
	const [result, setResult] = useState<string | null>(null);
	const canSubmit = useCan("ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION");
	const canLock = useCan("ATTENDANCE_LOCK");
	const { canMarkSection } = useMarkableSections();
	const [reload, setReload] = useState(0);

	// Only the sections of the campus and academic year picked in the top bar are listed; changing either refetches.
	useEffect(() => {
		setOverview(null);
		getAttendanceOverview(date, campusId, academicYearId)
			.then((next) => {
				setOverview(next);
				setError(null);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load attendance overview"));
	}, [date, campusId, academicYearId, reload]);

	const rows = overview?.classes ?? [];
	const submittedCount = rows.filter((row) => row.registerStatus === "SUBMITTED").length;
	// A class teacher submits only their own sections, so only those are counted.
	const markableRows = rows.filter((row) => canMarkSection(row.sectionId));
	const draftCount = markableRows.filter((row) => row.registerStatus === "DRAFT" && row.marked > 0).length;
	const leftOut =
		confirming === "submit"
			? markableRows.filter((row) => row.registerStatus === null || (row.registerStatus === "DRAFT" && row.marked === 0)).length
			: rows.filter((row) => row.registerStatus === null || row.registerStatus === "DRAFT").length;

	function openConfirm(action: "submit" | "lock") {
		setMenuAnchor(null);
		setConfirming(action);
	}

	async function handleConfirm() {
		if (!confirming) return;
		setSaving(true);
		setError(null);
		setResult(null);
		try {
			if (confirming === "submit") {
				const { submittedCount: done, skippedCount } = await submitDraftRegisters(date, campusId, academicYearId);
				setResult(`Submitted ${registers(done)}${skippedCount > 0 ? `; skipped ${skippedCount} (no marks saved, or academic year closed)` : ""}.`);
			} else {
				const { lockedCount, skippedCount } = await lockSubmittedRegisters(date, campusId, academicYearId);
				setResult(`Locked ${registers(lockedCount)}${skippedCount > 0 ? `; skipped ${skippedCount} (academic year closed)` : ""}.`);
			}
			setReload((n) => n + 1);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : `Failed to ${confirming} registers`);
		} finally {
			setConfirming(null);
			setSaving(false);
		}
	}

	const classOptions = useMemo(() => {
		const seen = new Map<number, string>();
		(overview?.classes ?? []).forEach((row) => seen.set(row.schoolClassId, row.className));
		return [...seen.entries()];
	}, [overview]);
	const sectionOptions = useMemo(() => [...new Set((overview?.classes ?? []).map((row) => row.sectionName))].sort(), [overview]);

	const filtered = useMemo<AttendanceClassRow[]>(
		() =>
			(overview?.classes ?? []).filter(
				(row) => (!classId || row.schoolClassId === Number(classId)) && (!sectionName || row.sectionName === sectionName) && (!status || row.status === status),
			),
		[overview, classId, sectionName, status],
	);
	const pageRows = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);
	const activeFilters: ActiveFilter[] = [
		...(classId ? [{ key: "class", label: `Class: ${classOptions.find(([id]) => String(id) === classId)?.[1] ?? classId}`, onDelete: () => { setClassId(""); setPage(0); } }] : []),
		...(sectionName ? [{ key: "section", label: `Section: ${sectionName}`, onDelete: () => { setSectionName(""); setPage(0); } }] : []),
		...(status ? [{ key: "status", label: `Status: ${status === "RECORDED" ? "Recorded" : "Pending"}`, onDelete: () => { setStatus(""); setPage(0); } }] : []),
	];
	const chartData = (overview?.classes ?? []).filter((row) => row.marked > 0).map((row) => ({ label: row.classLabel, rate: row.ratePercent }));

	function clearFilters() {
		setClassId("");
		setSectionName("");
		setStatus("");
		setPage(0);
	}

	return (
		<Stack spacing={3}>
			{error && <Alert severity="error">{error}</Alert>}
			{result && (
				<Alert severity="success" onClose={() => setResult(null)}>
					{result}
				</Alert>
			)}

			<Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" } }}>
				<KpiTile icon={<GroupsIcon />} tint="violet" label="Students enrolled" value={overview?.studentsEnrolled ?? "—"} />
				<KpiTile icon={<EventAvailableIcon />} tint="green" label="Present" value={overview?.present ?? "—"} detail={overview && overview.late > 0 ? `${overview.late} late` : undefined} />
				<KpiTile icon={<PersonOffIcon />} tint="pink" label="Absent" value={overview?.absent ?? "—"} />
				<KpiTile
					icon={<ScheduleIcon />}
					tint="orange"
					label="Attendance not recorded"
					value={overview ? `${overview.classesNotRecorded} ${overview.classesNotRecorded === 1 ? "class" : "classes"}` : "—"}
					detail={overview ? `of ${overview.classesTotal}` : undefined}
				/>
			</Box>

			<Paper sx={{ p: 2.5 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
						<Typography variant="h6">Class attendance</Typography>
						<Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
							<Typography variant="body2" sx={{ color: colors.inkSoft }}>
								{filtered.length === 0 ? "No classes" : `Showing ${page * rowsPerPage + 1}–${Math.min((page + 1) * rowsPerPage, filtered.length)} of ${filtered.length} classes`}
							</Typography>
							<IconButton aria-label="Attendance actions" aria-haspopup="menu" aria-expanded={Boolean(menuAnchor)} onClick={(event) => setMenuAnchor(event.currentTarget)}>
								<MoreVertIcon fontSize="small" />
							</IconButton>
							<Menu
								anchorEl={menuAnchor}
								open={Boolean(menuAnchor)}
								onClose={() => setMenuAnchor(null)}
								anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
								transformOrigin={{ vertical: "top", horizontal: "right" }}
							>
								<MenuItem
									onClick={() => {
										setFilterAnchor(menuAnchor);
										setMenuAnchor(null);
									}}
								>
									<ListItemIcon>
										<FilterListIcon fontSize="small" />
									</ListItemIcon>
									Filters{activeFilters.length > 0 ? ` (${activeFilters.length})` : ""}
								</MenuItem>
								{canSubmit && (
									<MenuItem disabled={draftCount === 0} onClick={() => openConfirm("submit")}>
										<ListItemIcon>
											<EventAvailableIcon fontSize="small" />
										</ListItemIcon>
										Submit all attendance ({draftCount})
									</MenuItem>
								)}
								{canLock && (
									<MenuItem disabled={submittedCount === 0} onClick={() => openConfirm("lock")}>
										<ListItemIcon>
											<LockIcon fontSize="small" />
										</ListItemIcon>
										Lock all attendance ({submittedCount})
									</MenuItem>
								)}
							</Menu>
						</Stack>
					</Box>

					{activeFilters.length > 0 && (
						<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.75 }}>
							<Button size="small" onClick={clearFilters}>
								Clear all
							</Button>
						</Box>
					)}

					<Popover
						open={Boolean(filterAnchor)}
						anchorEl={filterAnchor}
						onClose={() => setFilterAnchor(null)}
						anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
						transformOrigin={{ vertical: "top", horizontal: "right" }}
						slotProps={{ paper: { role: "dialog", "aria-label": "Filters", sx: { mt: 0.5, p: 2, width: "min(360px, calc(100vw - 32px))" } } }}
					>
						<Stack spacing={1.5}>
							<TextField select size="small" label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); setPage(0); }}>
								<MenuItem value="">All classes</MenuItem>
								{classOptions.map(([id, name]) => (
									<MenuItem key={id} value={id}>
										{name}
									</MenuItem>
								))}
							</TextField>
							<TextField select size="small" label="Section" value={sectionName} onChange={(e) => { setSectionName(e.target.value); setPage(0); }}>
								<MenuItem value="">All sections</MenuItem>
								{sectionOptions.map((name) => (
									<MenuItem key={name} value={name}>
										{name}
									</MenuItem>
								))}
							</TextField>
							<TextField select size="small" label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
								<MenuItem value="">All statuses</MenuItem>
								<MenuItem value="RECORDED">Recorded</MenuItem>
								<MenuItem value="PENDING">Pending</MenuItem>
							</TextField>
						</Stack>
					</Popover>

					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Class &amp; section</TableCell>
									<TableCell>Class teacher</TableCell>
									<TableCell align="center">Present</TableCell>
									<TableCell align="center">Absent</TableCell>
									<TableCell align="center">Late</TableCell>
									<TableCell sx={{ minWidth: 180 }}>Attendance rate</TableCell>
									<TableCell>Status</TableCell>
									<TableCell align="right">Action</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{pageRows.map((row) => {
									const recorded = row.status === "RECORDED";
									return (
										<TableRow key={row.sectionId} hover>
											<TableCell sx={{ fontWeight: 700 }}>{row.classLabel}</TableCell>
											<TableCell>{row.teacher ?? "—"}</TableCell>
											<TableCell align="center">{recorded ? row.present : "—"}</TableCell>
											<TableCell align="center" sx={{ color: recorded && row.absent > 0 ? colors.bad : undefined, fontWeight: 600 }}>
												{recorded ? row.absent : "—"}
											</TableCell>
											<TableCell align="center" sx={{ color: recorded && row.late > 0 ? colors.warn : undefined, fontWeight: 600 }}>
												{recorded ? row.late : "—"}
											</TableCell>
											<TableCell>
												{recorded && row.marked > 0 ? (
													<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
														<Typography variant="body2" sx={{ width: 40, fontVariantNumeric: "tabular-nums" }}>
															{row.ratePercent}%
														</Typography>
														<LinearProgress
															variant="determinate"
															value={row.ratePercent}
															sx={{ flexGrow: 1, height: 8, borderRadius: 4, backgroundColor: colors.paperSunken, "& .MuiLinearProgress-bar": { borderRadius: 4, backgroundColor: rateColor(row.ratePercent) } }}
														/>
													</Stack>
												) : (
													<Typography variant="body2" sx={{ color: colors.inkFaint }}>
														—
													</Typography>
												)}
											</TableCell>
											<TableCell>
												<Chip
													size="small"
													label={recorded ? "Recorded" : "Pending"}
													sx={{ fontWeight: 600, color: recorded ? colors.ok : colors.warn, backgroundColor: recorded ? colors.tintGreen : colors.tintOrange }}
												/>
											</TableCell>
											<TableCell align="right">
												<Button
													size="small"
													variant={recorded ? "outlined" : "contained"}
													color={recorded ? "inherit" : "primary"}
													onClick={() => onOpenRegister({ schoolClassId: row.schoolClassId, sectionId: row.sectionId, date, label: row.classLabel })}
												>
													{recorded ? "View" : "Mark Now"}
												</Button>
											</TableCell>
										</TableRow>
									);
								})}
								{overview && pageRows.length === 0 && (
									<TableRow>
										<TableCell colSpan={8} align="center" sx={{ py: 5, color: colors.inkSoft }}>
											{overview.classes.length === 0 ? "No sections have enrolled students yet." : "No classes match these filters."}
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</TableContainer>
					<TablePagination
						component="div"
						count={filtered.length}
						page={page}
						onPageChange={(_, next) => setPage(next)}
						rowsPerPage={rowsPerPage}
						onRowsPerPageChange={(e) => {
							setRowsPerPage(Number(e.target.value));
							setPage(0);
						}}
						rowsPerPageOptions={[10, 25, 50]}
					/>
				</Stack>
			</Paper>

			<Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", lg: "1.2fr 1fr" } }}>
				<SectionCard title="Attendance by class" icon={<BarChartIcon fontSize="small" />} tint="violet">
					<Box sx={{ height: 260 }}>
						{chartData.length > 0 ? (
							<ResponsiveContainer width="100%" height="100%">
								<BarChart data={chartData} margin={{ top: 16 }}>
									<CartesianGrid strokeDasharray="3 3" vertical={false} stroke={colors.rule} />
									<XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 12 }} />
									<YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(value) => `${value}%`} tickLine={false} axisLine={false} width={44} />
									<RechartsTooltip formatter={(value) => `${value}%`} />
									<Bar dataKey="rate" name="Attendance rate" radius={[6, 6, 0, 0]}>
										{chartData.map((item) => (
											<Cell key={item.label} fill={rateColor(item.rate)} />
										))}
									</Bar>
								</BarChart>
							</ResponsiveContainer>
						) : (
							<Box sx={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
								<Typography variant="body2" sx={{ color: colors.inkFaint }}>
									{overview ? "No attendance marked for this day." : "Loading…"}
								</Typography>
							</Box>
						)}
					</Box>
				</SectionCard>

				<SectionCard title="Attendance activity" icon={<ScheduleIcon fontSize="small" />} tint="blue">
					{overview && overview.activity.length > 0 ? (
						<Stack spacing={1.5}>
							{overview.activity.map((item, index) => {
								const style = ACTIVITY_ICON[item.kind];
								return (
									<Box key={`${item.title}-${index}`} sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
										<Box sx={{ width: 36, height: 36, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: style.color, backgroundColor: style.bg }}>
											{style.icon}
										</Box>
										<Box sx={{ minWidth: 0, flexGrow: 1 }}>
											<Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
												{item.title}
											</Typography>
											<Typography variant="caption" noWrap sx={{ color: colors.inkSoft, display: "block" }}>
												{item.detail}
											</Typography>
										</Box>
										{item.at && (
											<Typography variant="caption" sx={{ color: colors.inkSoft, flexShrink: 0 }}>
												{new Date(item.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
											</Typography>
										)}
									</Box>
								);
							})}
						</Stack>
					) : (
						<Box sx={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center" }}>
							<Typography variant="body2" sx={{ color: colors.inkFaint }}>
								{overview ? "Nothing recorded yet." : "Loading…"}
							</Typography>
						</Box>
					)}
				</SectionCard>
			</Box>
			<Dialog open={confirming !== null} onClose={() => !saving && setConfirming(null)}>
				<DialogTitle>{confirming === "submit" ? "Submit all attendance" : "Lock all attendance"}</DialogTitle>
				<DialogContent>
					<DialogContentText>
						{confirming === "submit"
							? `Submit ${registers(draftCount)} already marked for ${date}?`
							: `Lock ${registers(submittedCount)} for ${date}? Locked registers cannot be corrected until unlocked.`}
					</DialogContentText>
					{leftOut > 0 && (
						<Alert severity="warning" sx={{ mt: 2 }}>
							{leftOut} {leftOut === 1 ? "class is" : "classes are"} {confirming === "submit" ? "not marked yet" : "not submitted yet"} and will be left as {leftOut === 1 ? "it is" : "they are"}.
						</Alert>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirming(null)} disabled={saving}>
						Cancel
					</Button>
					<Button variant="contained" onClick={handleConfirm} disabled={saving}>
						{confirming === "submit" ? `Submit ${draftCount}` : `Lock ${submittedCount}`}
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
