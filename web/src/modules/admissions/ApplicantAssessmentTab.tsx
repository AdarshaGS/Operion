import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import { getApplicantAssessment, saveApplicantAssessment } from "../../api/admissions";
import { ApiError } from "../../api/client";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { ASSESSMENT_OUTCOMES, outcomeLabel } from "./admissionStatus";

interface ComponentRow {
	name: string;
	score: string;
	maxScore: string;
}

const num = (v: string) => (v.trim() === "" ? null : Number(v));

/** Entrance assessment: optional components, totals (summed server-side when blank) and the outcome. */
export function ApplicantAssessmentTab({ applicantId, onChanged }: { applicantId: number; onChanged: () => void }) {
	const canManage = useCan("STUDENT_MANAGE");
	const stamp = useSuccessStamp();
	const [assessedOn, setAssessedOn] = useState("");
	const [totalScore, setTotalScore] = useState("");
	const [maxScore, setMaxScore] = useState("");
	const [outcome, setOutcome] = useState<string>("PENDING");
	const [remarks, setRemarks] = useState("");
	const [components, setComponents] = useState<ComponentRow[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		let cancelled = false;
		getApplicantAssessment(applicantId)
			.then((a) => {
				if (cancelled || !a) return;
				setAssessedOn(a.assessedOn ?? "");
				setTotalScore(a.totalScore?.toString() ?? "");
				setMaxScore(a.maxScore?.toString() ?? "");
				setOutcome(a.outcome);
				setRemarks(a.remarks ?? "");
				setComponents(a.components.map((c) => ({ name: c.name, score: c.score?.toString() ?? "", maxScore: c.maxScore?.toString() ?? "" })));
			})
			.catch((err) => {
				if (cancelled) return;
				// 404 = no assessment recorded yet, so the empty form is right; anything else (403, 5xx, network) must not
				// look like "nothing recorded" or a Save would overwrite the real assessment.
				if (err instanceof ApiError && err.status === 404) return;
				setLoadFailed(true);
				setError(err instanceof ApiError ? err.message : "Failed to load the assessment");
			});
		return () => {
			cancelled = true;
		};
	}, [applicantId]);

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await saveApplicantAssessment(applicantId, {
				assessedOn: assessedOn || null,
				totalScore: num(totalScore),
				maxScore: num(maxScore),
				outcome: outcome as "PASS" | "FAIL" | "PENDING",
				remarks: remarks || null,
				components: components.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), score: num(c.score), maxScore: num(c.maxScore) })),
			});
			stamp.show("Assessment saved");
			onChanged();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the assessment");
		} finally {
			setSaving(false);
		}
	}

	function setRow(i: number, patch: Partial<ComponentRow>) {
		setComponents((prev) => prev.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
	}

	return (
		<Stack component="form" spacing={2} onSubmit={handleSave}>
			{error && <Alert severity="error">{error}</Alert>}
			<Stack direction="row" spacing={2}>
				<TextField label="Assessed on" type="date" value={assessedOn} onChange={(e) => setAssessedOn(e.target.value)} disabled={!canManage} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
				<TextField select label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)} disabled={!canManage} fullWidth>
					{ASSESSMENT_OUTCOMES.map((o) => (
						<MenuItem key={o} value={o}>
							{outcomeLabel(o)}
						</MenuItem>
					))}
				</TextField>
			</Stack>
			<Typography variant="subtitle2">Components (optional)</Typography>
			{components.map((c, i) => (
				<Stack key={i} direction="row" spacing={1} sx={{ alignItems: "center" }}>
					<TextField label="Name" size="small" value={c.name} onChange={(e) => setRow(i, { name: e.target.value })} disabled={!canManage} fullWidth />
					<TextField label="Score" size="small" type="number" value={c.score} onChange={(e) => setRow(i, { score: e.target.value })} disabled={!canManage} sx={{ width: 110 }} />
					<TextField label="Out of" size="small" type="number" value={c.maxScore} onChange={(e) => setRow(i, { maxScore: e.target.value })} disabled={!canManage} sx={{ width: 110 }} />
					{canManage && (
						<IconButton aria-label="Remove component" size="small" onClick={() => setComponents((prev) => prev.filter((_, idx) => idx !== i))}>
							<DeleteIcon fontSize="small" />
						</IconButton>
					)}
				</Stack>
			))}
			{canManage && components.length < 20 && (
				<Button size="small" startIcon={<AddIcon />} sx={{ alignSelf: "flex-start" }} onClick={() => setComponents((prev) => [...prev, { name: "", score: "", maxScore: "" }])}>
					Add component
				</Button>
			)}
			<Stack direction="row" spacing={2}>
				<TextField label="Total score" type="number" value={totalScore} onChange={(e) => setTotalScore(e.target.value)} disabled={!canManage} helperText="Leave blank to sum the components" fullWidth />
				<TextField label="Out of" type="number" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} disabled={!canManage} fullWidth />
			</Stack>
			<TextField label="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} disabled={!canManage} multiline minRows={2} fullWidth />
			{canManage && (
				<Button type="submit" variant="contained" disabled={saving || loadFailed} sx={{ alignSelf: "flex-start" }}>
					Save assessment
				</Button>
			)}
		</Stack>
	);
}
