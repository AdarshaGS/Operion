import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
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
	type PeriodRosterResponse,
	type PeriodSlotResponse,
	type SubjectPercentageRow,
	getPeriodRoster,
	getSubjectPercentages,
	listMyPeriods,
	listPeriodSlots,
	savePeriodMarks,
	submitPeriodRegister,
} from "../../api/attendance";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import { listSuspendedInSection } from "../../api/studentSuspensions";
import { useAuth } from "../../auth/AuthContext";
import { useCampusAndYearFiltered } from "../../layout/scopedSchoolClasses";
import { colors } from "../../theme";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";

const STATUS_OPTIONS = ["PRESENT", "ABSENT", "LATE", "HALF_DAY", "LEAVE"];

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

function errorText(err: unknown): string {
	return err instanceof Error ? err.message : "Something went wrong";
}

/** Period-wise attendance (shown only when the organisation turned it on): mark a period's roster, plus a subject-percentage report. */
export function PeriodAttendancePanel() {
	const { hasPermission, hasAnyPermission } = useAuth();
	const canMark = hasAnyPermission(["ATTENDANCE_MARK", "ATTENDANCE_MARK_ANY_SECTION"]);
	const classLabel = useSchoolClassLabel();
	const [date, setDate] = useState(todayIso());
	const [classes, setClasses] = useState<SchoolClassResponse[]>([]);
	const [sections, setSections] = useState<SectionResponse[]>([]);
	const [classId, setClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [slots, setSlots] = useState<PeriodSlotResponse[]>([]);
	const [slotsTitle, setSlotsTitle] = useState("");
	const [roster, setRoster] = useState<PeriodRosterResponse | null>(null);
	const [draft, setDraft] = useState<Record<number, { status: string; remark: string }>>({});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [from, setFrom] = useState(`${todayIso().slice(0, 8)}01`);
	const [to, setTo] = useState(todayIso());
	const [report, setReport] = useState<SubjectPercentageRow[] | null>(null);

	const scopedClasses = useCampusAndYearFiltered(classes);

	// A class picked under another campus or year is dropped when the top bar changes.
	useEffect(() => {
		if (classId && !scopedClasses.some((c) => String(c.id) === classId)) setClassId("");
	}, [scopedClasses, classId]);

	useEffect(() => {
		listSchoolClasses().then(setClasses).catch(() => setClasses([]));
	}, []);

	useEffect(() => {
		setSectionId("");
		if (!classId) {
			setSections([]);
			return;
		}
		listSections(Number(classId)).then(setSections).catch(() => setSections([]));
	}, [classId]);

	async function run(action: () => Promise<void>) {
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			await action();
		} catch (err) {
			setError(errorText(err));
		} finally {
			setBusy(false);
		}
	}

	const showMine = () =>
		run(async () => {
			setRoster(null);
			setSlots(await listMyPeriods(date));
			setSlotsTitle("My periods");
		});

	const showSection = () =>
		run(async () => {
			setRoster(null);
			setSlots(await listPeriodSlots(Number(sectionId), date));
			setSlotsTitle("Periods of the section");
		});

	const openSlot = (slot: PeriodSlotResponse) =>
		run(async () => {
			const loaded = await getPeriodRoster(slot.sectionId, slot.date, slot.periodId);
			const next: Record<number, { status: string; remark: string }> = {};
			loaded.students.forEach((s) => {
				next[s.studentEnrollmentId] = { status: s.status ?? "", remark: s.remark ?? "" };
			});
			if (loaded.period.registerStatus !== "SUBMITTED") {
				// Prefill suspended / on-leave students that have no saved mark yet.
				const suspended = await listSuspendedInSection(slot.sectionId, slot.date).catch(() => []);
				suspended.forEach((p) => {
					if (next[p.studentEnrollmentId] && !next[p.studentEnrollmentId].status) {
						next[p.studentEnrollmentId] = { status: p.status, remark: p.remarks ?? "" };
					}
				});
			}
			setDraft(next);
			setRoster(loaded);
		});

	function payload() {
		return Object.entries(draft)
			.filter(([, v]) => v.status)
			.map(([id, v]) => ({ studentEnrollmentId: Number(id), status: v.status, remark: v.remark.trim() || null }));
	}

	const save = () =>
		run(async () => {
			if (!roster) return;
			const p = roster.period;
			setRoster(await savePeriodMarks(p.sectionId, p.date, p.periodId, payload()));
			setNotice("Draft saved");
		});

	const submit = () =>
		run(async () => {
			if (!roster) return;
			const p = roster.period;
			await savePeriodMarks(p.sectionId, p.date, p.periodId, payload());
			setRoster(await submitPeriodRegister(p.sectionId, p.date, p.periodId));
			setNotice("Period attendance submitted");
		});

	const loadReport = () =>
		run(async () => {
			setReport(await getSubjectPercentages(Number(sectionId), from, to));
		});

	const submitted = roster?.period.registerStatus === "SUBMITTED";
	const allMarked = !!roster && roster.students.every((s) => !!draft[s.studentEnrollmentId]?.status);

	return (
		<Stack spacing={2}>
			<Paper variant="outlined" sx={{ p: 2 }}>
				<Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { md: "center" } }}>
					<TextField label="Date" type="date" size="small" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					{canMark && (
						<Button variant="contained" disabled={busy} onClick={showMine}>
							My periods
						</Button>
					)}
					<TextField select label="Class" size="small" value={classId} onChange={(e) => setClassId(e.target.value)} sx={{ minWidth: 160 }}>
						{scopedClasses.map((c) => (
							<MenuItem key={c.id} value={String(c.id)}>
								{classLabel(c)}
							</MenuItem>
						))}
					</TextField>
					<TextField select label="Section" size="small" value={sectionId} onChange={(e) => setSectionId(e.target.value)} sx={{ minWidth: 120 }}>
						{sections.map((s) => (
							<MenuItem key={s.id} value={String(s.id)}>
								{s.name}
							</MenuItem>
						))}
					</TextField>
					<Button variant="outlined" disabled={busy || !sectionId} onClick={showSection}>
						Show periods
					</Button>
				</Stack>
			</Paper>
			{error && <Alert severity="error">{error}</Alert>}
			{notice && <Alert severity="success">{notice}</Alert>}

			{slotsTitle && !roster && (
				<Paper variant="outlined">
					<Typography variant="subtitle1" sx={{ p: 2, fontWeight: 700 }}>
						{slotsTitle} on {date}
					</Typography>
					{slots.length === 0 ? (
						<Typography sx={{ px: 2, pb: 2, color: colors.inkSoft }}>No periods found (the timetable may not be published).</Typography>
					) : (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Period</TableCell>
										<TableCell>Section</TableCell>
										<TableCell>Subject</TableCell>
										<TableCell>Teacher</TableCell>
										<TableCell>Status</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{slots.map((slot) => (
										<TableRow key={`${slot.sectionId}-${slot.periodId}`}>
											<TableCell>
												{slot.periodLabel} ({slot.startTime.slice(0, 5)}-{slot.endTime.slice(0, 5)})
											</TableCell>
											<TableCell>{slot.sectionLabel}</TableCell>
											<TableCell>{slot.subjectName}</TableCell>
											<TableCell>
												{slot.teacherName}
												{slot.substituted && <Chip size="small" label="Substitute" sx={{ ml: 1 }} />}
											</TableCell>
											<TableCell>{slot.registerStatus === "NOT_STARTED" ? "Not started" : slot.registerStatus === "DRAFT" ? "Draft" : "Submitted"}</TableCell>
											<TableCell align="right">
												{canMark && (
													<Button size="small" disabled={busy} onClick={() => openSlot(slot)}>
														{slot.registerStatus === "SUBMITTED" ? "View" : "Mark"}
													</Button>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Paper>
			)}

			{roster && (
				<Paper variant="outlined">
					<Stack direction="row" sx={{ p: 2, justifyContent: "space-between", alignItems: "center" }}>
						<Box>
							<Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
								{roster.period.subjectName} - {roster.period.periodLabel}, {roster.period.sectionLabel}
							</Typography>
							<Typography variant="body2" sx={{ color: colors.inkSoft }}>
								{roster.period.date} - {submitted ? "Submitted (locked)" : "Draft"}
							</Typography>
						</Box>
						<Button onClick={() => setRoster(null)}>Back to periods</Button>
					</Stack>
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Roll</TableCell>
									<TableCell>Student</TableCell>
									<TableCell>Status</TableCell>
									<TableCell>Remark</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{roster.students.map((s) => (
									<TableRow key={s.studentEnrollmentId}>
										<TableCell>{s.rollNumber ?? ""}</TableCell>
										<TableCell>{s.studentName}</TableCell>
										<TableCell>
											<TextField
												select
												size="small"
												value={draft[s.studentEnrollmentId]?.status ?? ""}
												disabled={submitted}
												onChange={(e) => setDraft({ ...draft, [s.studentEnrollmentId]: { ...draft[s.studentEnrollmentId], status: e.target.value } })}
												sx={{ minWidth: 130 }}
											>
												{STATUS_OPTIONS.map((o) => (
													<MenuItem key={o} value={o}>
														{o}
													</MenuItem>
												))}
											</TextField>
										</TableCell>
										<TableCell>
											<TextField
												size="small"
												value={draft[s.studentEnrollmentId]?.remark ?? ""}
												disabled={submitted}
												onChange={(e) => setDraft({ ...draft, [s.studentEnrollmentId]: { ...draft[s.studentEnrollmentId], remark: e.target.value } })}
											/>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
					{!submitted && (
						<Stack direction="row" spacing={1} sx={{ p: 2 }}>
							<Button variant="outlined" disabled={busy} onClick={save}>
								Save draft
							</Button>
							<Button variant="contained" disabled={busy || !allMarked} onClick={submit}>
								Submit
							</Button>
						</Stack>
					)}
				</Paper>
			)}

			{hasPermission("ATTENDANCE_VIEW") && (
				<Paper variant="outlined" sx={{ p: 2 }}>
					<Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
						Subject attendance percentage
					</Typography>
					<Stack direction={{ xs: "column", md: "row" }} spacing={2}>
						<TextField label="From" type="date" size="small" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
						<TextField label="To" type="date" size="small" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
						<Button variant="outlined" disabled={busy || !sectionId} onClick={loadReport}>
							Run report (uses the section above)
						</Button>
					</Stack>
					{report &&
						(report.length === 0 ? (
							<Typography sx={{ mt: 2, color: colors.inkSoft }}>No submitted period registers in this range.</Typography>
						) : (
							<TableContainer sx={{ mt: 2 }}>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Roll</TableCell>
											<TableCell>Student</TableCell>
											<TableCell>Subject</TableCell>
											<TableCell align="right">Present / Periods</TableCell>
											<TableCell align="right">%</TableCell>
										</TableRow>
									</TableHead>
									<TableBody>
										{report.map((r) => (
											<TableRow key={`${r.studentEnrollmentId}-${r.subjectId}`}>
												<TableCell>{r.rollNumber ?? ""}</TableCell>
												<TableCell>{r.studentName}</TableCell>
												<TableCell>{r.subjectName}</TableCell>
												<TableCell align="right">
													{r.presentPeriods} / {r.totalPeriods}
												</TableCell>
												<TableCell align="right">{r.percentage.toFixed(1)}</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						))}
				</Paper>
			)}
		</Stack>
	);
}
