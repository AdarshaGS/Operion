import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import ListItemText from "@mui/material/ListItemText";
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
import { Link as RouterLink, useLocation, useSearchParams } from "react-router-dom";
import AddIcon from "@mui/icons-material/Add";
import { ApiError } from "../../api/client";
import {
	assignHomeworkToSections,
	cancelHomework,
	listHomework,
	updateHomework,
	type HomeworkResponse,
	type LearningScope,
} from "../../api/learning";
import { AssetLink } from "../../components/AssetLink";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { MoreMenu } from "../../components/MoreMenu";
import { AttachmentField } from "./AttachmentField";
import { canWriteHomework } from "./homeworkAccess";
import { TabActions } from "./TabActions";
import { filterByTopBar } from "./topBarFilter";

/** "18 of 25 done", plus the not-done count when there is one. */
function doneSummary(hw: Pick<HomeworkResponse, "done" | "lateDone" | "notDone" | "enrolled">): string {
	const text = `${hw.done + hw.lateDone} of ${hw.enrolled} done`;
	return hw.notDone > 0 ? `${text}, ${hw.notDone} not done` : text;
}

/** Assign homework per section/subject and record who has done it (#226). Shared by the admin
 * Learning page and the teacher portal - the server scopes what each caller sees and may write.
 * `campusId` and `academicYearId` limit the list to one campus and year (null or missing = all). */
export function HomeworkPanel({ scope, campusId = null, academicYearId = null }: { scope: LearningScope; campusId?: number | null; academicYearId?: number | null }) {
	const [allItems, setItems] = useState<HomeworkResponse[]>([]);
	const items = useMemo(() => filterByTopBar(allItems, { campusId, academicYearId }), [allItems, campusId, academicYearId]);
	// The picked section lives in the address, so it is still there on the way back from a homework's own page.
	const { pathname, search } = useLocation();
	const [searchParams, setSearchParams] = useSearchParams();
	const sectionParam = Number(searchParams.get("section"));
	const sectionFilter = scope.sections.some((s) => s.sectionId === sectionParam) ? sectionParam : "";
	const [error, setError] = useState<string | null>(null);
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<HomeworkResponse | null>(null);
	const [cancelBusy, setCancelBusy] = useState(false);
	const [cancelling, setCancelling] = useState<HomeworkResponse | null>(null);

	const writableSections = useMemo(() => scope.sections.filter((s) => s.writableSubjectIds.length > 0), [scope]);

	// Bumped on every load, so a list that arrives after a newer request is ignored.
	const listVersion = useRef(0);

	function refresh() {
		const started = ++listVersion.current;
		listHomework(sectionFilter === "" ? undefined : sectionFilter)
			.then((list) => {
				if (started === listVersion.current) setItems(list);
			})
			.catch((err) => {
				if (started === listVersion.current) setError(err instanceof ApiError ? err.message : "Failed to load homework");
			});
	}

	// eslint-disable-next-line react-hooks/exhaustive-deps
	useEffect(refresh, [sectionFilter]);

	function setSectionFilter(value: string) {
		setSearchParams(
			(current) => {
				const next = new URLSearchParams(current);
				if (value === "") next.delete("section");
				else next.set("section", value);
				return next;
			},
			{ replace: true },
		);
	}

	async function handleCancel(id: number) {
		setCancelBusy(true);
		try {
			await cancelHomework(id);
			setCancelling(null);
			refresh();
		} catch (err) {
			setCancelling(null);
			setError(err instanceof ApiError ? err.message : "Failed to cancel homework");
		} finally {
			setCancelBusy(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<TabActions>
					<TextField select size="small" label="Section" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} sx={{ width: 180 }}>
						<MenuItem value="">All sections</MenuItem>
						{scope.sections.map((s) => (
							<MenuItem key={s.sectionId} value={s.sectionId}>
								{s.className} – {s.sectionName}
							</MenuItem>
						))}
					</TextField>
					{writableSections.length > 0 && (
						<Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>
							Assign
						</Button>
					)}
				</TabActions>
				{error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
				{items.length === 0 && <Alert severity="info">No homework yet.</Alert>}

				{items.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Title</TableCell>
									<TableCell>Section</TableCell>
									<TableCell>Subject</TableCell>
									<TableCell>Due</TableCell>
									<TableCell>Done</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{items.map((hw) => (
									<TableRow key={hw.id} sx={{ opacity: hw.status === "CANCELLED" ? 0.5 : 1 }}>
										<TableCell>
											{hw.title}
											{hw.status === "CANCELLED" && <Chip label="Cancelled" size="small" sx={{ ml: 1 }} />}
											{hw.attachmentUrl && (
												<AssetLink url={hw.attachmentUrl} sx={{ ml: 1 }} variant="caption">
													attachment
												</AssetLink>
											)}
										</TableCell>
										<TableCell>{hw.className} – {hw.sectionName}</TableCell>
										<TableCell>{hw.subjectName}</TableCell>
										<TableCell>{hw.dueDate}</TableCell>
										<TableCell>{doneSummary(hw)}</TableCell>
										<TableCell align="right">
											<Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end", alignItems: "center" }}>
												<Button size="small" component={RouterLink} to={`${pathname}/homework/${hw.id}`} state={{ backSearch: search }}>{canWriteHomework(scope, hw) ? "Track" : "View"}</Button>
												{hw.status === "ACTIVE" && canWriteHomework(scope, hw) && (
													<MoreMenu
														label={`Actions for ${hw.title}`}
														actions={[
															{ label: "Edit", onClick: () => setEditing(hw) },
															{ label: "Cancel homework", onClick: () => setCancelling(hw) },
														]}
													/>
												)}
											</Stack>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>

			{creating && (
				<AssignDialog
					scope={scope}
					onClose={() => setCreating(false)}
					onCreated={() => {
						setCreating(false);
						refresh();
					}}
				/>
			)}
			{editing && (
				<EditDialog
					homework={editing}
					onClose={() => setEditing(null)}
					onSaved={() => {
						setEditing(null);
						refresh();
					}}
				/>
			)}
			<ConfirmDialog
				open={cancelling !== null}
				title="Cancel homework"
				message={`Cancel "${cancelling?.title ?? ""}"? It will no longer count as due.`}
				confirmLabel="Cancel homework"
				busy={cancelBusy}
				onConfirm={() => cancelling && handleCancel(cancelling.id)}
				onClose={() => setCancelling(null)}
			/>
		</Paper>
	);
}

function AssignDialog({ scope, onClose, onCreated }: { scope: LearningScope; onClose: () => void; onCreated: () => void }) {
	const writable = scope.sections.filter((s) => s.writableSubjectIds.length > 0);
	const [subjectId, setSubjectId] = useState<number | "">("");
	const [sectionIds, setSectionIds] = useState<number[]>([]);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [attachmentRef, setAttachmentRef] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	// Subjects the caller can write in at least one section; sections are then limited to that subject.
	const subjects = scope.subjects.filter((sub) => writable.some((sec) => sec.writableSubjectIds.includes(sub.id)));
	const sections = subjectId === "" ? [] : writable.filter((sec) => sec.writableSubjectIds.includes(subjectId));

	function handleSubject(id: number) {
		setSubjectId(id);
		setSectionIds((current) => current.filter((sectionId) => writable.find((sec) => sec.sectionId === sectionId)?.writableSubjectIds.includes(id)));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (subjectId === "" || sectionIds.length === 0) {
			setError("Choose a subject and at least one section");
			return;
		}
		setSaving(true);
		try {
			await assignHomeworkToSections({ sectionIds, subjectId, title, description: description || null, dueDate, attachmentRef });
			onCreated();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to assign homework");
			setSaving(false);
		}
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={handleSubmit}>
			<DialogTitle>Assign homework</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField select required label="Subject" value={subjectId} onChange={(e) => handleSubject(Number(e.target.value))}>
						{subjects.map((s) => (
							<MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
						))}
					</TextField>
					<TextField
						select
						required
						label="Sections"
						value={sectionIds}
						disabled={subjectId === ""}
						onChange={(e) => setSectionIds(e.target.value as unknown as number[])}
						slotProps={{
							select: {
								multiple: true,
								renderValue: (selected) =>
									(selected as number[])
										.map((id) => sections.find((s) => s.sectionId === id))
										.filter((s) => s !== undefined)
										.map((s) => `${s.className} – ${s.sectionName}`)
										.join(", "),
							},
						}}
					>
						{sections.map((s) => (
							<MenuItem key={s.sectionId} value={s.sectionId}>
								<Checkbox checked={sectionIds.includes(s.sectionId)} />
								<ListItemText primary={`${s.className} – ${s.sectionName}`} />
							</MenuItem>
						))}
					</TextField>
					<TextField required label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
					<TextField label="Instructions" multiline minRows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
					<TextField required type="date" label="Due date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					<AttachmentField value={attachmentRef} onChange={setAttachmentRef} onError={setError} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Assign</Button>
			</DialogActions>
		</Dialog>
	);
}

function EditDialog({ homework, onClose, onSaved }: { homework: HomeworkResponse; onClose: () => void; onSaved: () => void }) {
	const [title, setTitle] = useState(homework.title);
	const [description, setDescription] = useState(homework.description ?? "");
	const [dueDate, setDueDate] = useState(homework.dueDate);
	const [attachmentRef, setAttachmentRef] = useState<string | null>(homework.attachmentRef);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		try {
			await updateHomework(homework.id, { title, description: description || null, dueDate, attachmentRef });
			onSaved();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save homework");
			setSaving(false);
		}
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={handleSubmit}>
			<DialogTitle>Edit homework</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField required label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
					<TextField label="Instructions" multiline minRows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
					<TextField required type="date" label="Due date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					<AttachmentField value={attachmentRef} onChange={setAttachmentRef} onError={setError} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Save</Button>
			</DialogActions>
		</Dialog>
	);
}
