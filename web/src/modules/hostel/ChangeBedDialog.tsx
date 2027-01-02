import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { ApiError } from "../../api/client";
import { changeBed, isGenderUnrecorded, type FreeBed } from "../../api/hostels";
import { todayIso } from "../../layout/selectedDate";

interface Props {
	/** The resident being moved; null keeps the dialog closed. */
	moving: { stayId: number; studentName: string } | null;
	freeBeds: FreeBed[];
	onClose: () => void;
	onDone: () => void;
}

/** Moves a resident to another bed. Their hostel fee carries over. */
export function ChangeBedDialog({ moving, freeBeds, onClose, onDone }: Props) {
	const [bedId, setBedId] = useState("");
	const [date, setDate] = useState(todayIso());
	const [askGender, setAskGender] = useState(false);
	const [genderConfirmed, setGenderConfirmed] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!moving) return;
		setBedId("");
		setDate(todayIso());
		setAskGender(false);
		setGenderConfirmed(false);
		setError(null);
	}, [moving]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!moving) return;
		setSubmitting(true);
		setError(null);
		try {
			await changeBed(moving.stayId, { bedId: Number(bedId), date, genderConfirmed });
			onDone();
		} catch (err) {
			if (isGenderUnrecorded(err)) setAskGender(true);
			else setError(err instanceof ApiError ? err.message : "Could not save");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={moving !== null} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
			<DialogTitle>Change bed</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					<TextField select label={`Move ${moving?.studentName ?? ""} to`} value={bedId} onChange={(e) => setBedId(e.target.value)} required fullWidth>
						{freeBeds.map((bed) => (
							<MenuItem key={bed.bedId} value={String(bed.bedId)}>
								Room {bed.roomNumber}, bed {bed.bedLabel}
							</MenuItem>
						))}
					</TextField>
					<TextField
						label="Move date"
						type="date"
						value={date}
						onChange={(e) => setDate(e.target.value)}
						required
						fullWidth
						slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
					/>
					{askGender && (
						<Alert severity="warning">
							<FormControlLabel
								control={<Checkbox checked={genderConfirmed} onChange={(e) => setGenderConfirmed(e.target.checked)} />}
								label="This student's gender is not recorded. I confirm they can stay in this hostel."
							/>
						</Alert>
					)}
					{error && <Alert severity="error">{error}</Alert>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || bedId === "" || (askGender && !genderConfirmed)}>
					Move
				</Button>
			</DialogActions>
		</Dialog>
	);
}
