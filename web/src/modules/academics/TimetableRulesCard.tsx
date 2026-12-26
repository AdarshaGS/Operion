import { useEffect, useState, type FormEvent } from "react";
import EditIcon from "@mui/icons-material/Edit";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Grid from "@mui/material/Grid";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { getTimetableSettings, updateTimetableSettings, type TimetableSettingsResponse } from "../../api/timetable";
import { useCan } from "../../auth/useCan";
import { ViewField } from "../settings/ViewField";

function toLimit(value: string): number | null {
	const number = Number(value);
	return value.trim() === "" || number <= 0 ? null : number;
}

interface RulesForm {
	gap: string;
	periodMinutes: string;
	perDay: string;
	perWeek: string;
}

function toForm(settings: TimetableSettingsResponse): RulesForm {
	return {
		gap: String(settings.gapMinutes),
		periodMinutes: settings.periodMinutes == null ? "" : String(settings.periodMinutes),
		perDay: settings.maxTeacherPeriodsPerDay == null ? "" : String(settings.maxTeacherPeriodsPerDay),
		perWeek: settings.maxTeacherPeriodsPerWeek == null ? "" : String(settings.maxTeacherPeriodsPerWeek),
	};
}

const EMPTY_FORM: RulesForm = { gap: "0", periodMinutes: "", perDay: "", perWeek: "" };

/** The org-wide timetable rules: the minimum gap between class periods, the standard class period length and the
 * most periods a teacher may take. Shown read-only first; the pencil switches to the form. Blank limits mean no
 * limit; breaks and special slots are exempt from the gap. */
export function TimetableRulesCard({ onChanged }: { onChanged?: (settings: TimetableSettingsResponse) => void }) {
	const canEdit = useCan("TIMETABLE_MANAGE");
	const [savedForm, setSavedForm] = useState<RulesForm>(EMPTY_FORM);
	const [form, setForm] = useState<RulesForm>(EMPTY_FORM);
	const [editing, setEditing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	function apply(settings: TimetableSettingsResponse) {
		const next = toForm(settings);
		setSavedForm(next);
		setForm(next);
		onChanged?.(settings);
	}

	useEffect(() => {
		getTimetableSettings()
			.then(apply)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load timetable rules"));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	function update(field: keyof RulesForm, value: string) {
		setForm((current) => ({ ...current, [field]: value }));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		setSaved(false);
		try {
			apply(
				await updateTimetableSettings({
					gapMinutes: Number(form.gap) || 0,
					periodMinutes: toLimit(form.periodMinutes),
					maxTeacherPeriodsPerDay: toLimit(form.perDay),
					maxTeacherPeriodsPerWeek: toLimit(form.perWeek),
				}),
			);
			setSaved(true);
			setEditing(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save timetable rules");
		} finally {
			setSubmitting(false);
		}
	}

	const minutes = (value: string) => (value ? `${value} min` : null);
	const limit = (value: string) => (value ? `${value} periods` : "No limit");

	return (
		<Stack spacing={2} component="form" onSubmit={handleSubmit} aria-label="Timetable rules">
			<Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
				<Typography variant="subtitle1">Timetable rules</Typography>
				{canEdit && !editing && (
					<Tooltip title="Edit">
						<IconButton
							size="small"
							aria-label="Edit timetable rules"
							onClick={() => {
								setSaved(false);
								setError(null);
								setEditing(true);
							}}
						>
							<EditIcon fontSize="small" />
						</IconButton>
					</Tooltip>
				)}
			</Stack>
			{error && <Alert severity="error">{error}</Alert>}
			{saved && <Alert severity="success">Timetable rules saved.</Alert>}
			{editing ? (
				<>
					<Stack direction={{ xs: "column", md: "row" }} spacing={2}>
						<TextField
							label="Minimum gap between class periods (minutes)"
							type="number"
							value={form.gap}
							onChange={(e) => update("gap", e.target.value)}
							helperText="Breaks and special slots are exempt. Existing periods are not changed."
							slotProps={{ htmlInput: { min: 0 } }}
							fullWidth
						/>
						<TextField
							label="Max periods per teacher per day"
							type="number"
							value={form.perDay}
							onChange={(e) => update("perDay", e.target.value)}
							helperText="Blank for no limit"
							slotProps={{ htmlInput: { min: 0 } }}
							fullWidth
						/>
						<TextField
							label="Max periods per teacher per week"
							type="number"
							value={form.perWeek}
							onChange={(e) => update("perWeek", e.target.value)}
							helperText="Blank for no limit"
							slotProps={{ htmlInput: { min: 0 } }}
							fullWidth
						/>
					</Stack>
					<TextField
						label="Standard class period length (minutes)"
						type="number"
						value={form.periodMinutes}
						onChange={(e) => update("periodMinutes", e.target.value)}
						helperText="New class periods default to this length. Breaks are added with their own times."
						slotProps={{ htmlInput: { min: 5, max: 240 } }}
						sx={{ maxWidth: { md: 420 } }}
					/>
					<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
						<Button
							onClick={() => {
								setForm(savedForm);
								setError(null);
								setEditing(false);
							}}
							disabled={submitting}
						>
							Cancel
						</Button>
						<Button type="submit" variant="contained" disabled={submitting}>
							{submitting ? "Saving..." : "Save"}
						</Button>
					</Box>
				</>
			) : (
				<Grid container spacing={2}>
					<ViewField label="Minimum gap between class periods" value={minutes(savedForm.gap)} size={{ xs: 12, sm: 6, md: 3 }} />
					<ViewField label="Max periods per teacher per day" value={limit(savedForm.perDay)} size={{ xs: 12, sm: 6, md: 3 }} />
					<ViewField label="Max periods per teacher per week" value={limit(savedForm.perWeek)} size={{ xs: 12, sm: 6, md: 3 }} />
					<ViewField label="Standard class period length" value={minutes(savedForm.periodMinutes)} size={{ xs: 12, sm: 6, md: 3 }} />
				</Grid>
			)}
		</Stack>
	);
}
