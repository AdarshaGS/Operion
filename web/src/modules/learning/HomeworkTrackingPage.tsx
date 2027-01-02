import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { ApiError } from "../../api/client";
import {
	getHomeworkSubmissions,
	listHomework,
	reviewHomeworkSubmission,
	saveHomeworkChecks,
	type HomeworkCheckInput,
	type HomeworkCheckResult,
	type HomeworkResponse,
	type HomeworkTrackingRow,
} from "../../api/learning";
import { AssetLink } from "../../components/AssetLink";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { canWriteHomework } from "./homeworkAccess";
import { useLearningScope } from "./useLearningScope";

const RESULT_LABEL: Record<HomeworkCheckResult, string> = { DONE: "Done", LATE: "Late", NOT_DONE: "Not done" };

function onlineChip(row: HomeworkTrackingRow) {
	if (row.status === "NOT_SUBMITTED") {
		return null;
	}
	return (
		<Stack direction="row" spacing={0.5}>
			<Chip label={row.status === "REVIEWED" ? "Reviewed" : "Submitted online"} size="small" color={row.status === "REVIEWED" ? "success" : "info"} />
			{row.late && <Chip label="Late" size="small" color="warning" />}
		</Stack>
	);
}

/** One homework's students: who has done it, notes and online answers. Opened from the Homework tab, in the main
 * app (/learning/homework/:homeworkId) and in the teacher portal (/portal/teaching/homework/:homeworkId). */
export function HomeworkTrackingPage() {
	const { homeworkId } = useParams();
	const navigate = useNavigate();
	const { pathname, state } = useLocation();
	const { scope, error: scopeError } = useLearningScope();
	const [homework, setHomework] = useState<HomeworkResponse | null | undefined>(undefined);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let current = true;
		setHomework(undefined);
		setError(null);
		listHomework()
			.then((list) => {
				if (current) setHomework(list.find((hw) => hw.id === Number(homeworkId)) ?? null);
			})
			.catch((err) => {
				if (current) setError(err instanceof ApiError ? err.message : "Failed to load homework");
			});
		return () => {
			current = false;
		};
	}, [homeworkId]);

	function goBack() {
		// Keeps the section that was picked in the list; always lands on the Homework tab.
		const params = new URLSearchParams((state as { backSearch?: string } | null)?.backSearch ?? "");
		params.set("tab", "homework");
		navigate(`${pathname.startsWith("/portal/teaching") ? "/portal/teaching" : "/learning"}?${params}`);
	}

	const problem = error ?? scopeError ?? (homework === null ? "This homework was not found, or you cannot see it." : null);
	if (problem) {
		return (
			<Stack spacing={2} sx={{ alignItems: "flex-start" }}>
				<Button startIcon={<ArrowBackIcon />} onClick={goBack}>Back to homework</Button>
				<Alert severity="error">{problem}</Alert>
			</Stack>
		);
	}
	if (!homework || !scope) {
		return <CircularProgress />;
	}
	return <HomeworkTracking key={homework.id} homework={homework} canWrite={homework.status === "ACTIVE" && canWriteHomework(scope, homework)} onBack={goBack} />;
}

interface Draft {
	result: HomeworkCheckResult | null;
	note: string;
}

const savedDraft = (row: HomeworkTrackingRow): Draft => ({ result: row.checkResult, note: row.checkNote ?? "" });

function HomeworkTracking({ homework, canWrite, onBack }: { homework: HomeworkResponse; canWrite: boolean; onBack: () => void }) {
	const [loaded, setLoaded] = useState(false);
	const [rows, setRows] = useState<HomeworkTrackingRow[]>([]);
	const [drafts, setDrafts] = useState<Record<number, Draft>>({});
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [confirmLeave, setConfirmLeave] = useState(false);
	const [feedbackFor, setFeedbackFor] = useState<HomeworkTrackingRow | null>(null);
	const [feedback, setFeedback] = useState("");
	const [reviewing, setReviewing] = useState(false);

	function load(next: HomeworkTrackingRow[]) {
		setLoaded(true);
		setRows(next);
		setDrafts(Object.fromEntries(next.map((row) => [row.studentId, savedDraft(row)])));
	}

	function refreshOnlineOnly() {
		getHomeworkSubmissions(homework.id)
			.then((next) => {
				// Keep unsaved marks; only the online answer columns move.
				setRows(next);
				setDrafts((current) => Object.fromEntries(next.map((row) => [row.studentId, current[row.studentId] ?? savedDraft(row)])));
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load students"));
	}

	useEffect(() => {
		getHomeworkSubmissions(homework.id)
			.then(load)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load students"));
	}, [homework.id]);

	const sorted = useMemo(() => [...rows].sort((a, b) => (a.rollNumber ?? Number.MAX_SAFE_INTEGER) - (b.rollNumber ?? Number.MAX_SAFE_INTEGER) || a.studentName.localeCompare(b.studentName)), [rows]);

	const changed = useMemo(() => {
		const list: HomeworkCheckInput[] = [];
		for (const row of rows) {
			const draft = drafts[row.studentId];
			if (!draft) continue;
			// A note belongs to a mark: clearing the mark clears its note too.
			const note = draft.result === null ? "" : draft.note.trim();
			if (draft.result !== row.checkResult || note !== (row.checkNote ?? "")) {
				list.push({ studentId: row.studentId, result: draft.result, note: note === "" ? null : note });
			}
		}
		return list;
	}, [rows, drafts]);
	const dirty = changed.length > 0;
	const unmarked = rows.filter((row) => !row.feeBlocked && drafts[row.studentId]?.result === null);

	function setResult(studentId: number, result: HomeworkCheckResult | null) {
		setDrafts((current) => ({ ...current, [studentId]: { ...current[studentId], result } }));
	}

	function setNote(studentId: number, note: string) {
		setDrafts((current) => ({ ...current, [studentId]: { ...current[studentId], note } }));
	}

	function markAllDone() {
		setDrafts((current) => {
			const next = { ...current };
			for (const row of unmarked) next[row.studentId] = { ...next[row.studentId], result: "DONE" };
			return next;
		});
	}

	async function handleSave() {
		setSaving(true);
		try {
			load(await saveHomeworkChecks(homework.id, changed));
			setError(null);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save");
		} finally {
			setSaving(false);
		}
	}

	function requestBack() {
		if (dirty) {
			setConfirmLeave(true);
		} else {
			onBack();
		}
	}

	async function handleReview() {
		if (!feedbackFor?.submissionId || reviewing) {
			return;
		}
		setReviewing(true);
		try {
			await reviewHomeworkSubmission(feedbackFor.submissionId, feedback);
			setFeedbackFor(null);
			setFeedback("");
			refreshOnlineOnly();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save review");
		} finally {
			setReviewing(false);
		}
	}

	return (
		<Stack spacing={2}>
			<Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", position: "sticky", top: "var(--app-bar-height, 0px)", zIndex: 2, bgcolor: "background.default", py: 1 }}>
				<IconButton aria-label="Back to homework" onClick={requestBack} sx={{ ml: -1 }}>
					<ArrowBackIcon />
				</IconButton>
				<Box sx={{ flexGrow: 1, minWidth: 0 }}>
					<Typography variant="h5" component="h1">{homework.title}</Typography>
					<Typography variant="body2" color="text.secondary">
						{homework.className} – {homework.sectionName} · {homework.subjectName} · Due {homework.dueDate}
						{homework.status === "CANCELLED" && " · Cancelled"}
					</Typography>
				</Box>
				{canWrite && (
					<>
						<Button onClick={markAllDone} disabled={saving || unmarked.length === 0}>
							Mark all done
						</Button>
						<Button variant="contained" disabled={!dirty || saving} onClick={handleSave}>Save</Button>
					</>
				)}
			</Stack>
			{error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
			{!loaded && !error && <CircularProgress />}
			{loaded && rows.length === 0 && <Alert severity="info">No students in this section.</Alert>}
			{rows.length > 0 && (
				<Paper sx={{ p: 3 }}>
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Roll</TableCell>
									<TableCell>Student</TableCell>
									<TableCell>Done?</TableCell>
									<TableCell>Note</TableCell>
									<TableCell>Online answer</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{sorted.map((row) => {
									const draft = drafts[row.studentId] ?? savedDraft(row);
									const canMark = canWrite && !row.feeBlocked;
									return (
										<TableRow key={row.studentId}>
											<TableCell>{row.rollNumber ?? "—"}</TableCell>
											<TableCell>
												{row.studentName}
												{canWrite && row.feeBlocked && (
													<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>Admission fee not paid, so this can't be marked</Typography>
												)}
											</TableCell>
											<TableCell>
												{canMark ? (
													<ToggleButtonGroup size="small" exclusive disabled={saving} value={draft.result} onChange={(_, next: HomeworkCheckResult | null) => setResult(row.studentId, next)} aria-label={`Result for ${row.studentName}`}>
														{(Object.keys(RESULT_LABEL) as HomeworkCheckResult[]).map((result) => (
															<ToggleButton key={result} value={result} color={result === "DONE" ? "success" : result === "LATE" ? "warning" : "error"}>
																{RESULT_LABEL[result]}
															</ToggleButton>
														))}
													</ToggleButtonGroup>
												) : (
													draft.result ? RESULT_LABEL[draft.result] : "Not marked"
												)}
											</TableCell>
											<TableCell sx={{ minWidth: 160 }}>
												{canMark ? draft.result !== null && (
													<TextField size="small" placeholder="Note" disabled={saving} value={draft.note} onChange={(e) => setNote(row.studentId, e.target.value)} slotProps={{ htmlInput: { maxLength: 200, "aria-label": `Note for ${row.studentName}` } }} />
												) : (
													draft.note
												)}
											</TableCell>
											<TableCell sx={{ maxWidth: 240 }}>
												{onlineChip(row)}
												{row.submissionText}
												{row.attachmentUrl && (
													<AssetLink url={row.attachmentUrl} sx={{ ml: 1 }}>
														file
													</AssetLink>
												)}
												{row.feedback && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>Feedback: {row.feedback}</Typography>}
											</TableCell>
											<TableCell align="right">
												{canMark && row.status === "SUBMITTED" && (
													<Button size="small" onClick={() => { setFeedbackFor(row); setFeedback(""); }}>Review</Button>
												)}
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</TableContainer>
				</Paper>
			)}
			{feedbackFor && (
				<Dialog open onClose={() => setFeedbackFor(null)} fullWidth maxWidth="sm">
					<DialogTitle>Review {feedbackFor.studentName}</DialogTitle>
					<DialogContent>
						<TextField fullWidth autoFocus label={`Feedback for ${feedbackFor.studentName}`} multiline minRows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} sx={{ mt: 1 }} />
					</DialogContent>
					<DialogActions>
						<Button onClick={() => setFeedbackFor(null)}>Cancel</Button>
						<Button variant="contained" disabled={reviewing} onClick={handleReview}>Mark reviewed</Button>
					</DialogActions>
				</Dialog>
			)}
			<ConfirmDialog
				open={confirmLeave}
				title="Discard changes?"
				message="Some marks are not saved yet. If you leave now they will be lost."
				confirmLabel="Discard"
				onConfirm={onBack}
				onClose={() => setConfirmLeave(false)}
			/>
		</Stack>
	);
}
