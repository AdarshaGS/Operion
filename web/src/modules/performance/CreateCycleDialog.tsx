import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Step from "@mui/material/Step";
import StepLabel from "@mui/material/StepLabel";
import Stepper from "@mui/material/Stepper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { createCycle, listGroups, type AppraisalCycle, type AppraisalGroup } from "../../api/performance";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { eligibilitySummary, metricsSummary, raiseSummary, trackedMetrics } from "./groupFormat";
import { GroupDialog } from "./GroupDialog";

const STEPS = ["Dates", "Metrics", "Eligibility"];

/**
 * Three steps: name and dates, the metrics each group is scored on, and what makes someone eligible for a raise. The last step creates the cycle.
 * Groups are shared by every cycle, so Edit on steps 2 and 3 saves at once and is not part of this cycle.
 */
export function CreateCycleDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (cycle: AppraisalCycle) => void }) {
	const campusId = useSelectedCampusId();
	const [step, setStep] = useState(0);
	const [name, setName] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [groups, setGroups] = useState<AppraisalGroup[] | null>(null);
	const [groupsError, setGroupsError] = useState<string | null>(null);
	const [editing, setEditing] = useState<AppraisalGroup | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const datesInvalid = startDate !== "" && endDate !== "" && endDate < startDate;
	const datesOk = name.trim() !== "" && startDate !== "" && endDate !== "" && !datesInvalid;

	const loadGroups = useCallback(() => {
		setGroupsError(null);
		return listGroups(campusId)
			.then(setGroups)
			.catch((err) => setGroupsError(err instanceof ApiError ? err.message : "Failed to load the groups"));
	}, [campusId]);

	useEffect(() => {
		void loadGroups();
	}, [loadGroups]);

	function save() {
		setSaving(true);
		setError(null);
		createCycle({ name: name.trim(), startDate, endDate })
			.then(onCreated)
			.catch((err) => {
				setError(err instanceof ApiError ? err.message : "The cycle could not be created");
				setSaving(false);
			});
	}

	const nothingTracked = groups !== null && groups.every((g) => trackedMetrics(g).length === 0);
	const last = step === STEPS.length - 1;

	return (
		<Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
			<DialogTitle>Create appraisal cycle</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ pt: 1 }}>
					<Stepper activeStep={step} alternativeLabel>
						{STEPS.map((label) => <Step key={label}><StepLabel>{label}</StepLabel></Step>)}
					</Stepper>
					{error && <Alert severity="error">{error}</Alert>}
					{step === 0 && (
						<>
							<TextField label="Cycle name" placeholder="e.g. Term 1 2026" value={name} onChange={(e) => setName(e.target.value)} autoFocus required fullWidth />
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField label="Review period starts" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required fullWidth slotProps={{ inputLabel: { shrink: true } }} />
								<TextField label="Review period ends" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required fullWidth error={datesInvalid}
									helperText={datesInvalid ? "The end cannot be before the start" : undefined} slotProps={{ inputLabel: { shrink: true } }} />
							</Stack>
						</>
					)}
					{step > 0 && (
						<>
							<Typography variant="body2" color="text.secondary">These settings are shared by every cycle. Changes are saved at once.</Typography>
							{groupsError && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void loadGroups()}>Retry</Button>}>{groupsError}</Alert>}
							{groups === null && !groupsError && <Skeleton variant="rounded" height={140} aria-label="Loading groups" />}
							{step === 1 && nothingTracked && (
								<Alert severity="warning">No group tracks a metric yet, so nobody will have an overall score. You can still create the cycle.</Alert>
							)}
							{groups?.map((g) => (
								<Paper key={g.id} variant="outlined" sx={{ p: 1.5 }}>
									<Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
										<Stack sx={{ minWidth: 0 }}>
											<Typography variant="subtitle2">{g.name}</Typography>
											<Typography variant="body2" color="text.secondary">
												{step === 1 ? metricsSummary(g) : `${eligibilitySummary(g)}. ${raiseSummary(g)}.`}
											</Typography>
										</Stack>
										<Button size="small" onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`}>Edit</Button>
									</Stack>
								</Paper>
							))}
						</>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>Cancel</Button>
				{step > 0 && <Button onClick={() => setStep(step - 1)} disabled={saving}>Back</Button>}
				{last ? (
					<Button variant="contained" onClick={save} disabled={saving || !datesOk}>{saving ? "Creating…" : "Create cycle"}</Button>
				) : (
					<Button variant="contained" onClick={() => setStep(step + 1)} disabled={step === 0 && !datesOk}>Next</Button>
				)}
			</DialogActions>
			{editing && groups && (
				<GroupDialog group={editing} groups={groups} onClose={() => setEditing(null)}
					onSaved={() => { setEditing(null); void loadGroups(); }} />
			)}
		</Dialog>
	);
}
