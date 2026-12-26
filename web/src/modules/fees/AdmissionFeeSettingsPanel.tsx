import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Paper from "@mui/material/Paper";
import Switch from "@mui/material/Switch";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getAdmissionSettings, updateAdmissionSettings, type AdmissionFeeClearanceMode } from "../../api/admission";
import { ApiError } from "../../api/client";
import { Can } from "../../auth/Can";

const MODE_OPTIONS: { mode: AdmissionFeeClearanceMode; label: string; help: string }[] = [
	{ mode: "OFF", label: "Off", help: "Admission fees are not tracked. Fees added for Everyone or a Class are still charged when a student joins." },
	{
		mode: "TRACK",
		label: "Track",
		help: "Fees are assigned and invoiced at enrolment, and the admission-fee status is shown.",
	},
	{
		mode: "BLOCK",
		label: "Block",
		help: "Coming next: will additionally block marks and academic records for students whose admission fee is pending. Until then it behaves like Track.",
	},
];

/** Whether enrolling a student charges the fees marked "Collect at admission" and tracks them. Anyone can read it; changing it (Edit) needs ORGANISATION_MANAGE because it switches a financial policy on for the whole school. */
export function AdmissionFeeSettingsPanel() {
	const [mode, setMode] = useState<AdmissionFeeClearanceMode | null>(null);
	const [assessmentRequired, setAssessmentRequired] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);
	const [editOpen, setEditOpen] = useState(false);
	const [draftMode, setDraftMode] = useState<AdmissionFeeClearanceMode>("OFF");
	const [draftAssessment, setDraftAssessment] = useState(false);
	const [editError, setEditError] = useState<string | null>(null);

	useEffect(() => {
		getAdmissionSettings()
			.then((settings) => {
				setMode(settings.feeClearanceMode);
				setAssessmentRequired(settings.assessmentRequired ?? false);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load admission fee settings"));
	}, []);

	function openEdit() {
		if (!mode) return;
		setDraftMode(mode);
		setDraftAssessment(assessmentRequired);
		setEditError(null);
		setSaved(false);
		setEditOpen(true);
	}

	async function handleSave() {
		setSaving(true);
		setEditError(null);
		try {
			const settings = await updateAdmissionSettings({ feeClearanceMode: draftMode, assessmentRequired: draftAssessment });
			setMode(settings.feeClearanceMode);
			setAssessmentRequired(settings.assessmentRequired ?? draftAssessment);
			setSaved(true);
			setEditOpen(false);
		} catch (err) {
			// The dialog stays open with the chosen values; the error shows inside it.
			setEditError(err instanceof ApiError ? err.message : "Failed to save admission fee settings");
		} finally {
			setSaving(false);
		}
	}

	if (!mode) {
		return (
			<Paper sx={{ p: 3 }}>
				{error ? <Alert severity="error">{error}</Alert> : <Typography variant="body2">Loading…</Typography>}
			</Paper>
		);
	}

	const current = MODE_OPTIONS.find((o) => o.mode === mode);

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Admission fee</Typography>
					<Can anyOf={["ORGANISATION_MANAGE"]}>
						<Button size="small" variant="outlined" onClick={openEdit}>
							Edit
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}
				{saved && <Alert severity="success">Saved.</Alert>}

				<Box>
					<Typography variant="body2">Fee clearance mode: {current?.label ?? mode}</Typography>
					{current && (
						<Typography variant="body2" color="text.secondary">
							{current.help}
						</Typography>
					)}
				</Box>

				<Box>
					<Typography variant="body2">Entrance assessment required: {assessmentRequired ? "Yes" : "No"}</Typography>
					<Typography variant="body2" color="text.secondary">
						{assessmentRequired
							? "Applicants need a passing entrance assessment before they can be moved to Offered."
							: "Applicants can be moved to Offered without an entrance assessment."}
					</Typography>
				</Box>

				<Typography variant="body2" color="text.secondary">
					Attendance is never blocked. Only the Fees module is affected - if Fees is switched off, none of this applies.
				</Typography>
			</Stack>

			<Dialog open={editOpen} onClose={() => setEditOpen(false)} fullWidth maxWidth="sm">
				<DialogTitle>Edit admission fee settings</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{editError && <Alert severity="error">{editError}</Alert>}
						<FormControl>
							<FormLabel id="admission-fee-mode-label">What happens at enrolment</FormLabel>
							<RadioGroup aria-labelledby="admission-fee-mode-label" value={draftMode} onChange={(e) => setDraftMode(e.target.value as AdmissionFeeClearanceMode)}>
								{MODE_OPTIONS.map((option) => (
									<Box key={option.mode} sx={{ mb: 1 }}>
										<FormControlLabel value={option.mode} control={<Radio />} label={option.label} sx={{ mr: 0 }} />
										<Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
											{option.help}
										</Typography>
									</Box>
								))}
							</RadioGroup>
						</FormControl>
						<Box>
							<FormControlLabel
								control={<Switch checked={draftAssessment} onChange={(e) => setDraftAssessment(e.target.checked)} />}
								label="Entrance assessment required before offer"
							/>
							<Typography variant="body2" color="text.secondary" sx={{ ml: 6 }}>
								Applicants need a passing entrance assessment before they can be moved to Offered.
							</Typography>
						</Box>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setEditOpen(false)}>Cancel</Button>
					<Button variant="contained" onClick={handleSave} disabled={saving}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
