import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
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
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { ApiError } from "../../api/client";
import { listGradeLevels, type GradeLevelResponse } from "../../api/gradeLevels";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import {
	computeYearResults,
	finaliseYearResults,
	getYearResults,
	overrideYearResult,
	unfinaliseYearResults,
	type SectionYearResultsResponse,
	type YearResultOutcome,
	type YearResultResponse,
} from "../../api/yearResults";
import { useAuth } from "../../auth/AuthContext";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { colors } from "../../theme";

const OUTCOME_LABEL: Record<YearResultOutcome, string> = {
	PROMOTED: "Promoted",
	DETAINED: "Detained",
	COMPLETED: "Completed",
	NEEDS_REVIEW: "Needs review",
};
const OUTCOME_COLOR: Record<YearResultOutcome, "success" | "error" | "info" | "warning"> = {
	PROMOTED: "success",
	DETAINED: "error",
	COMPLETED: "info",
	NEEDS_REVIEW: "warning",
};
const OVERRIDE_OPTIONS: YearResultOutcome[] = ["PROMOTED", "DETAINED", "COMPLETED"];

function formatDateTime(iso: string | null): string {
	return iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

/** Year-end result per section: compute from published FINAL report cards, override with a reason, then finalise
 * (locks marks entry and publishing for the section) - promotion later uses the finalised outcome. */
export function YearResultsPage() {
	const navigate = useNavigate();
	const { hasPermission } = useAuth();
	const academicYearId = useSelectedAcademicYearId();
	const canManage = hasPermission("REPORT_CARD_PUBLISH");
	const canUnfinalise = hasPermission("YEAR_RESULT_UNFINALISE");

	const [classes, setClasses] = useState<SchoolClassResponse[]>([]);
	const [grades, setGrades] = useState<GradeLevelResponse[]>([]);
	const [sections, setSections] = useState<SectionResponse[]>([]);
	const [classId, setClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [data, setData] = useState<SectionYearResultsResponse | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [overrideTarget, setOverrideTarget] = useState<YearResultResponse | null>(null);
	const [overrideOutcome, setOverrideOutcome] = useState<YearResultOutcome>("PROMOTED");
	const [overrideReason, setOverrideReason] = useState("");
	const [unfinaliseOpen, setUnfinaliseOpen] = useState(false);
	const [unfinaliseReason, setUnfinaliseReason] = useState("");

	useEffect(() => {
		listGradeLevels().then(setGrades).catch(() => {});
	}, []);
	useEffect(() => {
		setClassId("");
		setSectionId("");
		setData(null);
		if (!academicYearId) return;
		listSchoolClasses(academicYearId).then(setClasses).catch(() => setClasses([]));
	}, [academicYearId]);
	useEffect(() => {
		setSectionId("");
		setData(null);
		setSections([]);
		if (!classId) return;
		listSections(Number(classId)).then(setSections).catch(() => setSections([]));
	}, [classId]);
	useEffect(() => {
		setData(null);
		setError(null);
		if (!sectionId || !academicYearId) return;
		let cancelled = false;
		getYearResults(Number(sectionId), academicYearId)
			.then((result) => {
				if (cancelled) return;
				setData(result);
				setError(null);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(err instanceof ApiError ? err.message : "Failed to load year results");
			});
		return () => {
			cancelled = true;
		};
	}, [sectionId, academicYearId]);

	const className = (c: SchoolClassResponse) =>
		c.displayName ?? `${grades.find((g) => g.id === c.gradeLevelId)?.name ?? "Class"}${c.campusName ? ` (${c.campusName})` : ""}`;

	const results = useMemo(() => data?.results ?? [], [data]);
	const unresolved = useMemo(() => results.filter((r) => r.effectiveOutcome === "NEEDS_REVIEW").length, [results]);
	const finalised = data?.lockStatus === "FINALISED";
	// Actions are only safe once the data shown belongs to the currently selected section.
	const loaded = data !== null && String(data.sectionId) === sectionId;

	async function run(action: () => Promise<SectionYearResultsResponse>, fallback: string) {
		setBusy(true);
		try {
			setData(await action());
			setError(null);
			return true;
		} catch (err) {
			setError(err instanceof ApiError ? err.message : fallback);
			return false;
		} finally {
			setBusy(false);
		}
	}

	async function submitOverride() {
		if (!overrideTarget || !data) return;
		setBusy(true);
		try {
			const saved = await overrideYearResult(overrideTarget.id, overrideOutcome, overrideReason.trim());
			setData({ ...data, results: data.results.map((r) => (r.id === saved.id ? saved : r)) });
			setOverrideTarget(null);
			setError(null);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to override the result");
			setOverrideTarget(null);
		} finally {
			setBusy(false);
		}
	}

	async function submitUnfinalise() {
		const ok = await run(() => unfinaliseYearResults(Number(sectionId), academicYearId!, unfinaliseReason.trim()), "Failed to reopen results");
		if (ok) setUnfinaliseOpen(false);
	}

	function banner() {
		if (!data) return null;
		if (data.lockStatus === "FINALISED") {
			return <Alert severity="success">Finalised on {formatDateTime(data.finalisedAt)}. Marks entry and publishing are locked for this section.</Alert>;
		}
		if (data.lockStatus === "REOPENED") {
			return <Alert severity="warning">Reopened on {formatDateTime(data.reopenedAt)}{data.reopenReason ? ` - ${data.reopenReason}` : ""}. Finalise again when done.</Alert>;
		}
		return <Alert severity="info">Draft - results are not finalised yet.</Alert>;
	}

	const finaliseButton = (
		<span>
			<Button
				variant="contained"
				disabled={busy || !loaded || unresolved > 0 || results.length === 0}
				onClick={() => run(() => finaliseYearResults(Number(sectionId), academicYearId!), "Failed to finalise results")}
			>
				Finalise results
			</Button>
		</span>
	);

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<IconButton onClick={() => navigate("/examinations")} aria-label="Back to examinations" sx={{ ml: -1 }}>
					<ArrowBackIcon />
				</IconButton>
				<Box>
					<Typography variant="h4" sx={{ fontWeight: 800, color: colors.ink }}>
						Year results
					</Typography>
					<Typography variant="body1" sx={{ color: colors.inkSoft }}>
						Compute, review and finalise each section's year-end outcome for the selected academic year.
					</Typography>
				</Box>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}

			<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
				<TextField select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} sx={{ minWidth: 220 }}>
					{classes.map((c) => (
						<MenuItem key={c.id} value={String(c.id)}>
							{className(c)}
						</MenuItem>
					))}
				</TextField>
				<TextField select label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!classId} sx={{ minWidth: 160 }}>
					{sections.map((s) => (
						<MenuItem key={s.id} value={String(s.id)}>
							{s.name}
						</MenuItem>
					))}
				</TextField>
				{canManage && (
					<Button
						variant="outlined"
						disabled={busy || !loaded || !academicYearId || finalised}
						onClick={() => run(() => computeYearResults(Number(sectionId), academicYearId!), "Failed to compute results")}
					>
						Compute results
					</Button>
				)}
			</Stack>

			{banner()}

			{data && (
				<Paper variant="outlined">
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Admission no.</TableCell>
								<TableCell>Student</TableCell>
								<TableCell>Computed</TableCell>
								<TableCell>Override</TableCell>
								<TableCell>Final outcome</TableCell>
								<TableCell>Reason</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{results.length === 0 && (
								<TableRow>
									<TableCell colSpan={7}>No results yet - compute results for this section.</TableCell>
								</TableRow>
							)}
							{results.map((r) => (
								<TableRow key={r.id}>
									<TableCell>{r.admissionNumber}</TableCell>
									<TableCell>{r.studentName}</TableCell>
									<TableCell>{OUTCOME_LABEL[r.computedOutcome]}</TableCell>
									<TableCell>{r.overrideOutcome ? OUTCOME_LABEL[r.overrideOutcome] : "-"}</TableCell>
									<TableCell>
										<Chip size="small" color={OUTCOME_COLOR[r.effectiveOutcome]} label={OUTCOME_LABEL[r.effectiveOutcome]} />
									</TableCell>
									<TableCell>{r.overrideReason}</TableCell>
									<TableCell align="right">
										{canManage && !finalised && (
											<Button
												size="small"
												disabled={busy || !loaded}
												onClick={() => {
													setOverrideTarget(r);
													setOverrideOutcome(r.overrideOutcome ?? (r.computedOutcome === "NEEDS_REVIEW" ? "PROMOTED" : r.computedOutcome));
													setOverrideReason("");
												}}
											>
												Override
											</Button>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Paper>
			)}

			{data && canManage && !finalised && (
				<Box>
					{unresolved > 0 ? (
						<Tooltip title={`${unresolved} student${unresolved === 1 ? "" : "s"} still need review - override them to a decision first`}>
							{finaliseButton}
						</Tooltip>
					) : (
						finaliseButton
					)}
				</Box>
			)}
			{data && finalised && canUnfinalise && (
				<Box>
					<Button variant="outlined" color="warning" disabled={busy} onClick={() => { setUnfinaliseReason(""); setUnfinaliseOpen(true); }}>
						Unfinalise
					</Button>
				</Box>
			)}

			<Dialog open={overrideTarget !== null} onClose={() => setOverrideTarget(null)} fullWidth maxWidth="xs">
				<DialogTitle>Override result{overrideTarget?.studentName ? ` - ${overrideTarget.studentName}` : ""}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Outcome" value={overrideOutcome} onChange={(e) => setOverrideOutcome(e.target.value as YearResultOutcome)}>
							{OVERRIDE_OPTIONS.map((o) => (
								<MenuItem key={o} value={o}>
									{OUTCOME_LABEL[o]}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Reason" required multiline minRows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOverrideTarget(null)}>Cancel</Button>
					<Button variant="contained" disabled={busy || !overrideReason.trim()} onClick={submitOverride}>
						Save override
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={unfinaliseOpen} onClose={() => setUnfinaliseOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Reopen results</DialogTitle>
				<DialogContent>
					<TextField sx={{ mt: 1 }} fullWidth label="Reason" required multiline minRows={2} value={unfinaliseReason} onChange={(e) => setUnfinaliseReason(e.target.value)} />
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setUnfinaliseOpen(false)}>Cancel</Button>
					<Button variant="contained" color="warning" disabled={busy || !unfinaliseReason.trim()} onClick={submitUnfinalise}>
						Unfinalise
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
