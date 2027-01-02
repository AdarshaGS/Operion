import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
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
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { ApiError } from "../../api/client";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { MoreMenu } from "../../components/MoreMenu";
import { parseTopicLines } from "./parseTopicLines";
import {
	addSyllabusTopics,
	archiveSyllabusTopic,
	getSyllabus,
	getSyllabusSummary,
	reorderSyllabus,
	setSyllabusProgress,
	updateSyllabusTopic,
	type LearningScope,
	type Syllabus,
	type SyllabusSummaryRow,
	type SyllabusTopic,
	type SyllabusTopicInput,
} from "../../api/learning";
import { TabActions } from "./TabActions";
import { filterByTopBar } from "./topBarFilter";

const MAX_TOPICS = 200;

function today(): string {
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface Selection {
	classId: number;
	subjectId: number;
}

/** Syllabus tracker: progress overview first, then one class and subject in detail. */
export function SyllabusPanel({ scope, campusId = null, academicYearId = null, initial = null }: { scope: LearningScope; campusId?: number | null; academicYearId?: number | null; initial?: Selection | null }) {
	const [selection, setSelection] = useState<Selection | null>(initial);
	if (selection) {
		return <SyllabusDetail key={`${selection.classId}:${selection.subjectId}`} scope={scope} selection={selection} onBack={() => setSelection(null)} />;
	}
	return <SyllabusOverview scope={scope} campusId={campusId} academicYearId={academicYearId} onOpen={setSelection} />;
}

function SyllabusOverview({ scope, campusId, academicYearId, onOpen }: { scope: LearningScope; campusId: number | null; academicYearId: number | null; onOpen: (selection: Selection) => void }) {
	const [rows, setRows] = useState<SyllabusSummaryRow[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [classId, setClassId] = useState<number | "">("");
	const [subjectId, setSubjectId] = useState<number | "">("");
	const visible = useMemo(() => (rows ? filterByTopBar(rows, { campusId, academicYearId }) : null), [rows, campusId, academicYearId]);
	const classes = Array.from(new Map(scope.sections.map((s) => [s.classId, s.className])).entries());

	useEffect(() => {
		let current = true;
		getSyllabusSummary()
			.then((list) => {
				if (current) setRows(list);
			})
			.catch((err) => {
				if (current) setError(err instanceof ApiError ? err.message : "Failed to load the syllabus");
			});
		return () => {
			current = false;
		};
	}, []);

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				{error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
				{classes.length > 0 && scope.subjects.length > 0 && (
					<TabActions>
						<TextField select size="small" label="Class" value={classId} onChange={(e) => setClassId(Number(e.target.value))} sx={{ width: 140 }}>
							{classes.map(([id, name]) => (
								<MenuItem key={id} value={id}>{name}</MenuItem>
							))}
						</TextField>
						<TextField select size="small" label="Subject" value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))} sx={{ width: 140 }}>
							{scope.subjects.map((s) => (
								<MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
							))}
						</TextField>
						<Button variant="outlined" disabled={classId === "" || subjectId === ""} onClick={() => classId !== "" && subjectId !== "" && onOpen({ classId, subjectId })}>
							Open syllabus
						</Button>
					</TabActions>
				)}
				{visible && visible.length === 0 && (
					<Alert severity="info">No syllabus has been started yet. Choose a class and subject to add topics.</Alert>
				)}
				{visible && visible.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Class</TableCell>
									<TableCell>Subject</TableCell>
									<TableCell sx={{ minWidth: 220 }}>Progress</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{visible.map((r) => (
									<TableRow
										key={`${r.sectionId}:${r.subjectId}`}
										hover
										tabIndex={0}
										sx={{ cursor: "pointer" }}
										onClick={() => onOpen({ classId: r.classId, subjectId: r.subjectId })}
										onKeyDown={(e) => e.key === "Enter" && onOpen({ classId: r.classId, subjectId: r.subjectId })}
									>
										<TableCell>{r.className} – {r.sectionName}</TableCell>
										<TableCell>{r.subjectName}</TableCell>
										<TableCell>
											<LinearProgress variant="determinate" value={r.total === 0 ? 0 : Math.round((r.completed / r.total) * 100)} sx={{ mb: 0.5 }} />
											<Typography variant="caption" color="text.secondary">
												{r.completed} of {r.total} topics
											</Typography>
											{r.behind > 0 && (
												<Typography variant="caption" color="error" sx={{ ml: 1 }}>{r.behind} behind</Typography>
											)}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
		</Paper>
	);
}

function SyllabusDetail({ scope, selection, onBack }: { scope: LearningScope; selection: Selection; onBack: () => void }) {
	const { classId, subjectId } = selection;
	const [syllabus, setSyllabus] = useState<Syllabus | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const [editing, setEditing] = useState<SyllabusTopic | null>(null);
	const [removing, setRemoving] = useState<SyllabusTopic | null>(null);
	const [dating, setDating] = useState<{ topic: SyllabusTopic; sectionId: number } | null>(null);
	// A refusal from a dialog shows inside that dialog; the page error sits behind it.
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	// Bumped by every save, so a load or save that finishes after a newer one is ignored.
	const version = useRef(0);
	const sections = scope.sections.filter((s) => s.classId === classId);
	const className = sections[0]?.className ?? "";
	const subjectName = scope.subjects.find((s) => s.id === subjectId)?.name ?? "";

	useEffect(() => {
		let current = true;
		const started = ++version.current;
		getSyllabus(classId, subjectId)
			.then((result) => {
				if (current && started === version.current) setSyllabus(result);
			})
			.catch((err) => {
				if (current && started === version.current) setError(err instanceof ApiError ? err.message : "Failed to load the syllabus");
			});
		return () => {
			current = false;
		};
	}, [classId, subjectId]);

	async function run(action: () => Promise<Syllabus>, failure: string, inDialog = false) {
		if (busyRef.current) return false;
		busyRef.current = true;
		setBusy(true);
		const started = ++version.current;
		try {
			const result = await action();
			if (started === version.current) setSyllabus(result);
			setError(null);
			setDialogError(null);
			return true;
		} catch (err) {
			const message = err instanceof ApiError ? err.message : failure;
			if (inDialog) setDialogError(message);
			else setError(message);
			return false;
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	}

	function openDialog(open: () => void) {
		setDialogError(null);
		open();
	}

	function move(index: number, by: -1 | 1) {
		if (!syllabus) return;
		const ids = syllabus.topics.map((t) => t.id);
		[ids[index], ids[index + by]] = [ids[index + by], ids[index]];
		void run(() => reorderSyllabus(classId, subjectId, ids), "Failed to reorder topics");
	}

	function setProgress(topic: SyllabusTopic, sectionId: number, completedOn: string | null) {
		void run(() => setSyllabusProgress(topic.id, sectionId, completedOn), "Failed to save progress");
	}

	const topics = syllabus?.topics ?? [];
	const canEdit = syllabus?.canEdit ?? false;

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
					<IconButton aria-label="Back to progress overview" onClick={onBack} sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
					<Typography variant="h6">{className} · {subjectName}</Typography>
				</Stack>
				{canEdit && (
					<TabActions>
						<Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog(() => setAdding(true))}>
							Add topics
						</Button>
					</TabActions>
				)}
				{error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
				{syllabus && topics.length === 0 && (
					<Alert severity="info">{canEdit ? "No topics yet. Add the chapters and topics to track." : "No topics have been added for this subject yet."}</Alert>
				)}
				{topics.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Topic</TableCell>
									<TableCell>Planned</TableCell>
									{sections.map((s) => (
										<TableCell key={s.sectionId}>{s.className} – {s.sectionName}</TableCell>
									))}
									{canEdit && <TableCell />}
								</TableRow>
							</TableHead>
							<TableBody>
								{topics.map((topic, index) => (
									<Fragment key={topic.id}>
										{(index === 0 || topics[index - 1].chapter !== topic.chapter) && (
											<TableRow>
												<TableCell colSpan={2 + sections.length + (canEdit ? 1 : 0)} sx={{ bgcolor: "action.hover", fontWeight: 600 }}>
													{topic.chapter || "General"}
												</TableCell>
											</TableRow>
										)}
										<TableRow>
											<TableCell>{topic.title}</TableCell>
											<TableCell>{topic.plannedDate ?? "–"}</TableCell>
											{sections.map((sec) => {
												const done = topic.progress.find((p) => p.sectionId === sec.sectionId);
												const writable = sec.writableSubjectIds.includes(subjectId);
												return (
													<TableCell key={sec.sectionId}>
														{done ? (
															<Typography variant="body2" title={`Marked by ${done.markedByName}`}>{done.completedOn}</Typography>
														) : (
															!writable && "–"
														)}
														{writable && (
															<Stack direction="row" spacing={0.5}>
																{done ? (
																	<>
																		<Button size="small" aria-label={`Change date for ${topic.title} in ${sec.sectionName}`} disabled={busy} onClick={() => openDialog(() => setDating({ topic, sectionId: sec.sectionId }))}>Change</Button>
																		<Button size="small" color="error" aria-label={`Clear ${topic.title} in ${sec.sectionName}`} disabled={busy} onClick={() => setProgress(topic, sec.sectionId, null)}>Clear</Button>
																	</>
																) : (
																	<>
																		<Button size="small" aria-label={`Mark ${topic.title} done in ${sec.sectionName}`} disabled={busy} onClick={() => setProgress(topic, sec.sectionId, today())}>Done today</Button>
																		<Button size="small" aria-label={`Pick a date for ${topic.title} in ${sec.sectionName}`} disabled={busy} onClick={() => openDialog(() => setDating({ topic, sectionId: sec.sectionId }))}>Earlier date</Button>
																	</>
																)}
															</Stack>
														)}
													</TableCell>
												);
											})}
											{canEdit && (
												<TableCell align="right">
													<MoreMenu
														label={`Actions for ${topic.title}`}
														disabled={busy}
														actions={[
															{ label: "Edit", onClick: () => openDialog(() => setEditing(topic)) },
															...(index > 0 ? [{ label: "Move up", onClick: () => move(index, -1) }] : []),
															...(index < topics.length - 1 ? [{ label: "Move down", onClick: () => move(index, 1) }] : []),
															{ label: "Remove", onClick: () => setRemoving(topic) },
														]}
													/>
												</TableCell>
											)}
										</TableRow>
									</Fragment>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
			{adding && (
				<AddTopicsDialog
					existing={topics.length}
					serverError={dialogError}
					onClose={() => setAdding(false)}
					onAdd={async (list) => {
						if (await run(() => addSyllabusTopics(classId, subjectId, list), "Failed to add topics", true)) setAdding(false);
					}}
				/>
			)}
			{editing && (
				<EditTopicDialog
					topic={editing}
					serverError={dialogError}
					onClose={() => setEditing(null)}
					onSave={async (input) => {
						if (await run(() => updateSyllabusTopic(editing.id, input), "Failed to save the topic", true)) setEditing(null);
					}}
				/>
			)}
			{dating && (
				<DateDialog
					topic={dating.topic}
					serverError={dialogError}
					initial={topicDone(dating.topic, dating.sectionId) ?? today()}
					onClose={() => setDating(null)}
					onSave={async (date) => {
						if (await run(() => setSyllabusProgress(dating.topic.id, dating.sectionId, date), "Failed to save progress", true)) setDating(null);
					}}
				/>
			)}
			<ConfirmDialog
				open={removing !== null}
				title="Remove topic"
				message={removing ? `Remove "${removing.title}" from the syllabus? Its progress is no longer shown.` : ""}
				confirmLabel="Remove"
				onClose={() => setRemoving(null)}
				onConfirm={async () => {
					if (busy) return;
					if (removing) await run(() => archiveSyllabusTopic(removing.id), "Failed to remove the topic");
					setRemoving(null);
				}}
			/>
		</Paper>
	);
}

function topicDone(topic: SyllabusTopic, sectionId: number): string | null {
	return topic.progress.find((p) => p.sectionId === sectionId)?.completedOn ?? null;
}

function AddTopicsDialog({ existing, serverError, onClose, onAdd }: { existing: number; serverError: string | null; onClose: () => void; onAdd: (topics: SyllabusTopicInput[]) => Promise<void> }) {
	const [chapter, setChapter] = useState("");
	const [text, setText] = useState("");
	const [plannedDate, setPlannedDate] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const list = parseTopicLines(chapter, text, plannedDate);
		if (list.length === 0) {
			setError("Enter at least one topic");
			return;
		}
		if (existing + list.length > MAX_TOPICS) {
			setError(`A syllabus can have at most ${MAX_TOPICS} topics`);
			return;
		}
		setSaving(true);
		await onAdd(list);
		setSaving(false);
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={handleSubmit}>
			<DialogTitle>Add topics</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{(error ?? serverError) && <Alert severity="error">{error ?? serverError}</Alert>}
					<TextField required label="Chapter" value={chapter} onChange={(e) => setChapter(e.target.value)} />
					<TextField required label="Topics" helperText="One topic per line" multiline minRows={5} value={text} onChange={(e) => setText(e.target.value)} />
					<TextField type="date" label="Planned date (optional)" value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Add</Button>
			</DialogActions>
		</Dialog>
	);
}

function EditTopicDialog({ topic, serverError, onClose, onSave }: { topic: SyllabusTopic; serverError: string | null; onClose: () => void; onSave: (input: SyllabusTopicInput) => Promise<void> }) {
	const [chapter, setChapter] = useState(topic.chapter);
	const [title, setTitle] = useState(topic.title);
	const [plannedDate, setPlannedDate] = useState(topic.plannedDate ?? "");
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		await onSave({ chapter: chapter.trim(), title: title.trim(), plannedDate: plannedDate || null });
		setSaving(false);
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="xs" component="form" onSubmit={handleSubmit}>
			<DialogTitle>Edit topic</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{serverError && <Alert severity="error">{serverError}</Alert>}
					<TextField required label="Chapter" value={chapter} onChange={(e) => setChapter(e.target.value)} />
					<TextField required label="Topic" value={title} onChange={(e) => setTitle(e.target.value)} />
					<TextField type="date" label="Planned date (optional)" value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Save</Button>
			</DialogActions>
		</Dialog>
	);
}

function DateDialog({ topic, initial, serverError, onClose, onSave }: { topic: SyllabusTopic; serverError: string | null; initial: string; onClose: () => void; onSave: (date: string) => Promise<void> }) {
	const [date, setDate] = useState(initial);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		await onSave(date);
		setSaving(false);
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="xs" component="form" onSubmit={handleSubmit}>
			<DialogTitle>Completed on</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{serverError && <Alert severity="error">{serverError}</Alert>}
					<Typography variant="body2">{topic.title}</Typography>
					<TextField required type="date" label="Date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today() } }} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Save</Button>
			</DialogActions>
		</Dialog>
	);
}
