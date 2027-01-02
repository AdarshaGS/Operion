import { useEffect, useRef, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import PrintIcon from "@mui/icons-material/Print";
import Tooltip from "@mui/material/Tooltip";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { ApiError } from "../../api/client";
import { getDiary, saveDiaryEntry, type ClassDiary, type DiaryEntry, type LearningScope } from "../../api/learning";
import { useAuth } from "../../auth/AuthContext";
import { setSelectedDate } from "../../layout/selectedDate";
import { printArea } from "../../utils/printArea";
import { buildDiaryMessage, formatDiaryDate, recordedEntries } from "./diaryMessage";
import { SyllabusTopicPicker } from "./SyllabusTopicPicker";
import { TabActions } from "./TabActions";

function toIso(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDay(iso: string, days: number): string {
	const [y, m, d] = iso.split("-").map(Number);
	return toIso(new Date(y, m - 1, d + days));
}

/** The class diary for one section and day: what each subject taught and the homework given. Staff print it
 * or copy it into a parents' WhatsApp group. Teachers edit only the subjects they teach. With `topBarDate` the day is the
 * one picked in the top bar, and changing it here changes it there; without it (the teacher portal) the day is its own. */
export function DiaryPanel({ scope, topBarDate }: { scope: LearningScope; topBarDate?: string }) {
	const { profile } = useAuth();
	const today = toIso(new Date());
	const [sectionId, setSectionId] = useState<number | "">(scope.sections.length === 1 ? scope.sections[0].sectionId : "");
	const [ownDate, setOwnDate] = useState(today);
	// The top bar also offers later days, which have no diary yet.
	const date = topBarDate === undefined ? ownDate : topBarDate > today ? today : topBarDate;
	const setDate = topBarDate === undefined ? setOwnDate : setSelectedDate;
	// What is being typed: a date field reports half-typed years (0002) that must not move the day.
	const [typedDate, setTypedDate] = useState<string | null>(null);
	const [diary, setDiary] = useState<ClassDiary | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<{ severity: "success" | "error"; text: string } | null>(null);
	const [editing, setEditing] = useState<DiaryEntry | null>(null);
	const latestKey = useRef("");
	const key = `${sectionId}:${date}`;

	useEffect(() => {
		latestKey.current = key;
		setDiary(null);
		setError(null);
		setNotice(null);
		if (sectionId === "" || !date) return;
		let current = true;
		getDiary(sectionId, date)
			.then((result) => {
				if (current) setDiary(result);
			})
			.catch((err) => {
				if (current) setError(err instanceof ApiError ? err.message : "Failed to load the diary");
			});
		return () => {
			current = false;
		};
	}, [sectionId, date, key]);

	const recorded = diary ? recordedEntries(diary) : [];

	function handleDate(value: string) {
		if (value >= "1900" && value <= today) {
			setTypedDate(null);
			setDate(value);
		} else {
			setTypedDate(value);
		}
	}

	async function handleCopy() {
		if (!diary) return;
		try {
			await navigator.clipboard.writeText(buildDiaryMessage(diary));
			setNotice({ severity: "success", text: "Copied. Paste it into WhatsApp." });
		} catch {
			setNotice({ severity: "error", text: "Could not copy. Allow clipboard access and try again." });
		}
	}

	async function handleSave(entry: DiaryEntry, taught: string, topicId: number | "") {
		const requestKey = latestKey.current;
		const result = await saveDiaryEntry({ sectionId: Number(sectionId), subjectId: entry.subjectId, date, taught: taught.trim() || null, syllabusTopicId: topicId === "" ? null : topicId });
		// A section or date picked while this was saving keeps its own diary.
		if (latestKey.current === requestKey) setDiary(result);
		setEditing(null);
	}

	return (
		<Stack spacing={2}>
			<TabActions>
				<TextField select size="small" label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value === "" ? "" : Number(e.target.value))} sx={{ width: 160 }}>
					{scope.sections.map((s) => (
						<MenuItem key={s.sectionId} value={s.sectionId}>{s.className}-{s.sectionName}</MenuItem>
					))}
				</TextField>
				<Stack direction="row" sx={{ alignItems: "center" }}>
					<IconButton size="small" aria-label="Previous day" onClick={() => setDate(shiftDay(date, -1))}><ChevronLeftIcon /></IconButton>
					<TextField size="small" type="date" label="Date" value={typedDate ?? date} sx={{ width: 155 }} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} onBlur={() => setTypedDate(null)} onChange={(e) => handleDate(e.target.value)} />
					<IconButton size="small" aria-label="Next day" disabled={date >= today} onClick={() => setDate(shiftDay(date, 1))}><ChevronRightIcon /></IconButton>
				</Stack>
				{diary && recorded.length > 0 && (
					<Stack direction="row">
						<Tooltip title="Print"><IconButton aria-label="Print" onClick={printArea}><PrintIcon /></IconButton></Tooltip>
						<Tooltip title="Copy message"><IconButton aria-label="Copy message" onClick={() => void handleCopy()}><ContentCopyIcon /></IconButton></Tooltip>
					</Stack>
				)}
			</TabActions>
			{notice && <Alert className="no-print" severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			{sectionId === "" && <Typography color="text.secondary">Choose a section to see its diary.</Typography>}
			{sectionId !== "" && !diary && !error && <CircularProgress />}
			{diary && (
				<Stack className="no-print" spacing={1.5}>
					{diary.entries.length === 0 && <Typography color="text.secondary">This class has no subjects yet.</Typography>}
					{diary.entries.map((entry) => (
						<Paper key={entry.subjectId} variant="outlined" sx={{ p: 2 }}>
							<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
								<Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{entry.subjectName}</Typography>
								{entry.canWrite && <Button size="small" onClick={() => setEditing(entry)}>Edit</Button>}
							</Stack>
							{entry.taught ? <Typography sx={{ whiteSpace: "pre-wrap" }}>{entry.taught}</Typography> : <Typography color="text.secondary">Nothing recorded.</Typography>}
							{entry.syllabusTopicTitle && <Typography variant="body2" color="text.secondary">Topic: {entry.syllabusTopicTitle}</Typography>}
							{entry.writtenByName && <Typography variant="caption" color="text.secondary">Written by {entry.writtenByName}</Typography>}
							{entry.homework.map((hw) => (
								<Typography key={hw.id} variant="body2" sx={{ mt: 0.5 }}>
									Homework: {hw.title} (due {formatDiaryDate(hw.dueDate)})
								</Typography>
							))}
						</Paper>
					))}
				</Stack>
			)}
			{diary && recorded.length > 0 && (
				<Box className="print-area" sx={{ "@media screen": { display: "none" }, color: "#000" }}>
					{profile?.organisationName && <Typography variant="h5">{profile.organisationName}</Typography>}
					<Typography variant="h6">Class diary: {diary.className}-{diary.sectionName}</Typography>
					<Typography sx={{ mb: 2 }}>{formatDiaryDate(diary.date)}</Typography>
					{recorded.map((entry) => (
						<Box key={entry.subjectId} sx={{ mb: 1.5 }}>
							<Typography sx={{ fontWeight: 600 }}>{entry.subjectName}</Typography>
							{entry.taught && <Typography sx={{ whiteSpace: "pre-wrap" }}>{entry.taught}</Typography>}
							{entry.syllabusTopicTitle && <Typography variant="body2">Topic: {entry.syllabusTopicTitle}</Typography>}
							{entry.homework.map((hw) => (
								<Typography key={hw.id} variant="body2">Homework: {hw.title} (due {formatDiaryDate(hw.dueDate)}){hw.description ? `. ${hw.description}` : ""}</Typography>
							))}
						</Box>
					))}
				</Box>
			)}
			{editing && diary && <EntryDialog classId={diary.classId} entry={editing} onClose={() => setEditing(null)} onSave={(taught, topicId) => handleSave(editing, taught, topicId)} />}
		</Stack>
	);
}

function EntryDialog({ classId, entry, onClose, onSave }: { classId: number; entry: DiaryEntry; onClose: () => void; onSave: (taught: string, topicId: number | "") => Promise<void> }) {
	const [taught, setTaught] = useState(entry.taught ?? "");
	const [topicId, setTopicId] = useState<number | "">(entry.syllabusTopicId ?? "");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		try {
			await onSave(taught, topicId);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the diary");
			setSaving(false);
		}
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={handleSubmit}>
			<DialogTitle>{entry.subjectName}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField label="What was taught" multiline minRows={3} value={taught} onChange={(e) => setTaught(e.target.value)} slotProps={{ htmlInput: { maxLength: 2000 } }} />
					<SyllabusTopicPicker classId={classId} subjectId={entry.subjectId} value={topicId} onChange={setTopicId} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={saving}>Save</Button>
			</DialogActions>
		</Dialog>
	);
}
