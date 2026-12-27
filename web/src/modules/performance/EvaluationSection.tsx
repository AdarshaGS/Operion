import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Rating from "@mui/material/Rating";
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
import AssessmentOutlinedIcon from "@mui/icons-material/AssessmentOutlined";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import { ApiError } from "../../api/client";
import type { Appraisal, Feedback, FeedbackInput, FeedbackSource } from "../../api/performance";
import { SectionCard } from "../../components/DashboardKit";
import { colors } from "../../theme";
import { formatScore, formatValue, targetValue } from "./kpiFormat";
import { InfoNote } from "./InfoNote";
import { formatDate } from "./reviewFormat";

const SOURCE_LABEL: Record<FeedbackSource, string> = { SELF: "Self-appraisal", MANAGER: "Manager", PEER: "Peer" };
const RATING_WORDS = ["", "Needs significant improvement", "Below expectations", "Meets expectations", "Exceeds expectations", "Outstanding"];

export interface EvaluationSectionProps {
	appraisal: Appraisal;
	canRate: boolean;
	onRate: (input: FeedbackInput) => Promise<unknown>;
	/** Lets the workflow card jump here. */
	formId: string;
	/** Whether your rating form is open. Otherwise a saved rating is text with a pencil button, and a missing one has an add button. */
	editing: boolean;
	onEditingChange: (editing: boolean) => void;
}

/**
 * The scored part of an appraisal: the metrics the organisation tracks (each with its weight and target), then the
 * reviewers' 1-5 ratings. The metric scores are calculated from records and are not editable; only the ratings are entered.
 */
export function EvaluationSection({ appraisal, canRate, onRate, formId, editing, onEditingChange }: EvaluationSectionProps) {
	const open = appraisal.cycle.status === "OPEN";
	const row = appraisal.scorecard.teachers[0] ?? null;
	const staffId = row?.personId;
	const mine = appraisal.feedback.find((f) => f.mine) ?? null;
	const canEdit = canRate && open;
	const showForm = canEdit && editing;
	const readable = showForm ? appraisal.feedback.filter((f) => f !== mine) : appraisal.feedback;
	// A one-person scorecard holds just that person's group.
	const metrics = appraisal.scorecard.groups[0]?.metrics ?? [];
	const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0);

	const overallScore = (
		<Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
			<Box>
				<Typography variant="caption" color="text.secondary">Overall score</Typography>
				<Typography sx={{ fontSize: "1.75rem", fontWeight: 800, lineHeight: 1.1, color: colors.ink, fontVariantNumeric: "tabular-nums" }}>
					{row ? formatScore(row.overallScore) : "—"}
				</Typography>
			</Box>
			<Tooltip title={open
				? "The cycle is still open, so this score can change as new records are added."
				: "The cycle is closed. This score was fixed when the cycle closed and does not change."}>
				<Chip size="small" variant="outlined" color={open ? "warning" : "default"} label={open ? "In progress" : "Cycle closed"} />
			</Tooltip>
		</Stack>
	);

	return (
		<SectionCard title="Performance evaluation" icon={<AssessmentOutlinedIcon fontSize="small" />} tint="violet" headerExtra={overallScore}>
			<Stack spacing={2.5}>
				{metrics.length === 0 ? (
					<Alert severity="info" variant="outlined">No metrics are being tracked, so there is no calculated score. Ratings below still apply.</Alert>
				) : !row ? (
					<Alert severity="info" variant="outlined">No scorecard is available for this person in this cycle.</Alert>
				) : (
					<TableContainer>
						<Table size="small" aria-label="Evaluation criteria" sx={{ minWidth: 540 }}>
							<TableHead>
								<TableRow>
									<TableCell>Criterion</TableCell>
									<TableCell align="right">Weight</TableCell>
									<TableCell align="right">Target</TableCell>
									<TableCell align="right">Result</TableCell>
									<TableCell align="right">Score</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{metrics.map((m, i) => {
									const cell = row.cells[i];
									const share = totalWeight === 0 ? 0 : Math.round((m.weight / totalWeight) * 100);
									return (
										<TableRow key={m.metric}>
											<TableCell>
												<Typography variant="body2" sx={{ fontWeight: 600 }}>{m.label}</Typography>
											</TableCell>
											<TableCell align="right">{share}%</TableCell>
											<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{targetValue(m)}</TableCell>
											<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
												{formatValue(cell.value, m.unit)}
											</TableCell>
											<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{formatScore(cell.score)}</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</TableContainer>
				)}

				<Divider />
				<Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
					<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>Reviewer ratings</Typography>
					{appraisal.feedback.length === 0 && (
						<InfoNote note="No ratings have been recorded for this cycle yet." />
					)}
					{canEdit && mine === null && !editing && (
						<Tooltip title="Add review">
							<IconButton color="primary" onClick={() => onEditingChange(true)} aria-label="Add review" sx={{ ml: "auto !important" }}>
								<AddIcon />
							</IconButton>
						</Tooltip>
					)}
				</Stack>
				{readable.length > 0 && (
					<Stack spacing={1.5} divider={<Divider flexItem />}>
						{readable.map((f) => <RatingRow key={f.id} feedback={f} onEdit={canEdit && f.mine ? () => onEditingChange(true) : undefined} />)}
					</Stack>
				)}

				{showForm && (
					<RatingForm key={`${appraisal.cycle.id}:${staffId}`} canRateAsManager={appraisal.staff?.canRateAsManager ?? false}
						reportingManagerName={appraisal.staff?.reportingManagerName ?? null} feedback={mine} onRate={onRate} formId={formId}
						onDone={() => onEditingChange(false)} />
				)}
				{canRate && !open && (
					<Alert severity="info" variant="outlined">This cycle is closed, so ratings can no longer be added or changed.</Alert>
				)}
				{!canRate && open && (
					<Typography variant="caption" color="text.secondary">You can view ratings but do not have permission to record them.</Typography>
				)}
			</Stack>
		</SectionCard>
	);
}

function RatingRow({ feedback, onEdit }: { feedback: Feedback; onEdit?: () => void }) {
	return (
		<Stack spacing={0.5}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
				<Chip size="small" label={SOURCE_LABEL[feedback.source]} variant={feedback.source === "MANAGER" ? "filled" : "outlined"} color={feedback.source === "MANAGER" ? "primary" : "default"} />
				{feedback.reviewerName && <Typography variant="body2" sx={{ fontWeight: 600 }}>{feedback.reviewerName}{feedback.mine ? " (you)" : ""}</Typography>}
				<Rating value={feedback.rating} readOnly size="small" aria-label={`Rated ${feedback.rating} out of 5`} />
				<Typography variant="body2" color="text.secondary">{feedback.rating}/5 · {RATING_WORDS[feedback.rating]}</Typography>
				<Typography variant="caption" color="text.secondary" sx={{ ml: "auto !important" }}>{formatDate(feedback.updatedAt)}</Typography>
				{onEdit && (
					<Tooltip title="Edit">
						<IconButton size="small" color="primary" onClick={onEdit} aria-label="Edit your rating">
							<EditIcon fontSize="small" />
						</IconButton>
					</Tooltip>
				)}
			</Stack>
			{feedback.comment ? (
				<Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{feedback.comment}</Typography>
			) : (
				<Typography variant="body2" color="text.secondary">No comment.</Typography>
			)}
		</Stack>
	);
}

/** One rating per reviewer per cycle: saving again replaces your earlier rating, so the pencil opens the form pre-filled with it. */
function RatingForm({ canRateAsManager, reportingManagerName, feedback, onRate, formId, onDone }: { canRateAsManager: boolean; reportingManagerName: string | null; feedback: Feedback | null; onRate: (input: FeedbackInput) => Promise<unknown>; formId: string; onDone: () => void }) {
	const [source, setSource] = useState<FeedbackSource>(!canRateAsManager ? "PEER" : feedback && feedback.source !== "SELF" ? feedback.source : "MANAGER");
	const [rating, setRating] = useState<number | null>(feedback?.rating ?? null);
	const [comment, setComment] = useState(feedback?.comment ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const unchanged = feedback !== null && feedback.source === source && feedback.rating === rating && (feedback.comment ?? "") === comment.trim();

	function save() {
		if (rating === null || saving) {
			return;
		}
		setSaving(true);
		setError(null);
		onRate({ source, rating, comment })
			.then(onDone)
			.catch((err) => setError(err instanceof ApiError ? err.message : "The rating could not be saved"))
			.finally(() => setSaving(false));
	}

	return (
		<Box id={formId} component="form" onSubmit={(e) => { e.preventDefault(); save(); }}
			sx={{ p: 2, borderRadius: 2, border: `1px solid ${colors.rule}`, backgroundColor: colors.paperSunken }}>
			<Stack spacing={2}>
				<Typography variant="subtitle2" component="h4">{feedback ? "Edit your rating" : "Add your rating"}</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				<Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" } }}>
					{canRateAsManager ? (
						<TextField select size="small" label="Rating as" value={source} onChange={(e) => setSource(e.target.value as FeedbackSource)} sx={{ minWidth: 150 }}>
							<MenuItem value="MANAGER">Manager</MenuItem>
							<MenuItem value="PEER">Peer</MenuItem>
						</TextField>
					) : (
						<Typography variant="body2" sx={{ fontWeight: 600 }}>Rating as Peer</Typography>
					)}
					<Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1, rowGap: 0.5 }}>
						<Rating name={`${formId}-rating`} value={rating} onChange={(_e, value) => setRating(value)} />
						<Typography variant="body2" color="text.secondary" sx={{ minWidth: { sm: 190 } }}>{rating ? RATING_WORDS[rating] : "Choose 1 to 5"}</Typography>
					</Stack>
				</Stack>
				{!canRateAsManager && (
					<Typography variant="caption" color="text.secondary">
						{reportingManagerName
							? `Only the reporting manager, ${reportingManagerName}, or the school owner can give the manager rating.`
							: "No reporting manager is set for this person, so only the school owner can give the manager rating."}
					</Typography>
				)}
				<TextField label="Comments" multiline minRows={2} fullWidth size="small" value={comment} onChange={(e) => setComment(e.target.value)}
					helperText="Visible to administrators. The staff member sees manager comments only once the cycle closes, and never who gave a peer rating." />
				<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
					<Button onClick={onDone} disabled={saving}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={rating === null || saving || unchanged}>
						{saving ? "Saving…" : feedback ? "Update rating" : "Save rating"}
					</Button>
				</Stack>
			</Stack>
		</Box>
	);
}
