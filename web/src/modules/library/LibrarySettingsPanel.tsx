import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import Grid from "@mui/material/Grid";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import EditIcon from "@mui/icons-material/Edit";
import { ApiError } from "../../api/client";
import { getLibrarySettings, updateLibrarySettings, type LibrarySettingsResponse } from "../../api/librarySettings";
import { Can } from "../../auth/Can";

type NumberField = Exclude<keyof LibrarySettingsResponse, "blockIssueOnOverdue">;

const NUMBER_FIELDS: { field: NumberField; label: string; helperText?: string }[] = [
	{ field: "maxLoansStudent", label: "Max books - student" },
	{ field: "maxLoansStaff", label: "Max books - staff" },
	{ field: "borrowingPeriodDaysStudent", label: "Borrowing period (days) - student" },
	{ field: "borrowingPeriodDaysStaff", label: "Borrowing period (days) - staff" },
	{
		field: "fineRatePerDay",
		label: "Overdue fine per day",
		helperText: "Charged for each day a book is kept past its due date. 0 means no automatic fine.",
	},
];

function count(value: number, unit: string): string {
	return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

function readableRules(settings: LibrarySettingsResponse): { label: string; value: string }[] {
	return [
		{ label: "Students can borrow", value: `${count(settings.maxLoansStudent, "book")} at a time, for ${count(settings.borrowingPeriodDaysStudent, "day")}` },
		{ label: "Staff can borrow", value: `${count(settings.maxLoansStaff, "book")} at a time, for ${count(settings.borrowingPeriodDaysStaff, "day")}` },
		{ label: "Overdue fine", value: settings.fineRatePerDay > 0 ? `₹${settings.fineRatePerDay.toLocaleString("en-IN")} per day` : "No automatic fine" },
		{ label: "Borrower with an overdue book", value: settings.blockIssueOnOverdue ? "Cannot take another book" : "Can still take another book" },
	];
}

/** Borrowing policy (#169: max concurrent loans + default period, per borrower type;
 * #170: block issue when a borrower already has an overdue book). Read-only until Edit, which turns the same card into a form. */
export function LibrarySettingsPanel() {
	const [settings, setSettings] = useState<LibrarySettingsResponse | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	/** Non-null while editing. */
	const [draft, setDraft] = useState<LibrarySettingsResponse | null>(null);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		getLibrarySettings()
			.then(setSettings)
			.catch((err) => setLoadError(err instanceof ApiError ? err.message : "Failed to load library settings"));
	}, []);

	function startEditing() {
		setDraft(settings);
		setSaveError(null);
	}

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		if (!draft) return;
		setSaving(true);
		setSaveError(null);
		try {
			setSettings(await updateLibrarySettings(draft));
			setDraft(null);
		} catch (err) {
			setSaveError(err instanceof ApiError ? err.message : "Failed to save library settings");
		} finally {
			setSaving(false);
		}
	}

	if (!settings) {
		return (
			<Paper sx={{ p: 3 }}>
				{loadError ? <Alert severity="error">{loadError}</Alert> : <Typography variant="body2">Loading…</Typography>}
			</Paper>
		);
	}

	if (draft) {
		return (
			<Paper sx={{ p: 3 }} component="form" onSubmit={handleSave} aria-label="Edit borrowing rules">
				<Stack spacing={2}>
					<Typography variant="h6">Borrowing rules</Typography>
					{saveError && <Alert severity="error">{saveError}</Alert>}
					<Grid container spacing={2}>
						{NUMBER_FIELDS.map(({ field, label, helperText }, index) => (
							<Grid key={field} size={{ xs: 12, sm: 6 }}>
								<TextField
									label={label}
									type="number"
									fullWidth
									autoFocus={index === 0}
									value={draft[field]}
									onChange={(e) => setDraft({ ...draft, [field]: Number(e.target.value) })}
									helperText={helperText}
									slotProps={{ htmlInput: { min: 0, step: field === "fineRatePerDay" ? "any" : 1 } }}
								/>
							</Grid>
						))}
					</Grid>
					<FormControlLabel
						control={<Switch checked={draft.blockIssueOnOverdue} onChange={(e) => setDraft({ ...draft, blockIssueOnOverdue: e.target.checked })} />}
						label="Block issuing a new book to a borrower who already has an overdue book"
					/>
					<Box sx={{ display: "flex", gap: 1 }}>
						<Button type="submit" variant="contained" disabled={saving}>
							Save
						</Button>
						<Button onClick={() => setDraft(null)} disabled={saving}>
							Cancel
						</Button>
					</Box>
				</Stack>
			</Paper>
		);
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
				<Typography variant="h6">Borrowing rules</Typography>
				<Can anyOf={["LIBRARY_BORROW_MANAGE"]}>
					<IconButton size="small" color="primary" aria-label="Edit borrowing rules" onClick={startEditing}>
						<EditIcon fontSize="small" />
					</IconButton>
				</Can>
			</Box>

			<Box component="dl" sx={{ m: 0 }}>
				{readableRules(settings).map(({ label, value }) => (
					<Box
						key={label}
						sx={{
							display: "grid",
							gridTemplateColumns: { xs: "1fr", sm: "280px 1fr" },
							columnGap: 2,
							py: 1.5,
							borderBottom: 1,
							borderColor: "divider",
							"&:last-of-type": { borderBottom: 0 },
						}}
					>
						<Typography component="dt" variant="body2" color="text.secondary">
							{label}
						</Typography>
						<Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 500 }}>
							{value}
						</Typography>
					</Box>
				))}
			</Box>
		</Paper>
	);
}
