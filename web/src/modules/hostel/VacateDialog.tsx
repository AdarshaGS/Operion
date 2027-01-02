import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { listOpenInvoices, vacateStay, type OpenInvoiceResponse } from "../../api/hostels";
import { todayIso } from "../../layout/selectedDate";

interface Props {
	open: boolean;
	stayId: number | null;
	studentName: string;
	onClose: () => void;
	onDone: () => void;
}

/** Ends a stay, showing the invoices that remain due. */
export function VacateDialog({ open, stayId, studentName, onClose, onDone }: Props) {
	const [date, setDate] = useState(todayIso());
	const [reason, setReason] = useState("");
	const [invoices, setInvoices] = useState<OpenInvoiceResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open || stayId === null) return;
		setDate(todayIso());
		setReason("");
		setError(null);
		setInvoices([]);
		let current = true;
		listOpenInvoices(stayId)
			.then((items) => current && setInvoices(items))
			.catch(() => current && setError("Could not check for unpaid hostel invoices."));
		return () => {
			current = false;
		};
	}, [open, stayId]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (stayId === null) return;
		setSubmitting(true);
		setError(null);
		try {
			await vacateStay(stayId, { toDate: date, reason: reason.trim() });
			onDone();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not vacate the bed");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
			<DialogTitle>Vacate bed</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					<Typography>{studentName} leaves the hostel.</Typography>
					<TextField label="Leaving date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required fullWidth slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} />
					<TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required fullWidth />
					{invoices.length > 0 && (
						<Alert severity="info">
							<Typography variant="body2">Later instalments stop. These invoices stay due:</Typography>
							<List dense disablePadding>
								{invoices.map((invoice) => (
									<ListItem key={invoice.invoiceId} disableGutters>
										<ListItemText primary={`${invoice.invoiceNumber} - ${invoice.outstanding} due`} secondary={`Due ${invoice.dueDate}`} />
									</ListItem>
								))}
							</List>
						</Alert>
					)}
					{error && <Alert severity="error">{error}</Alert>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || reason.trim() === ""}>
					Vacate
				</Button>
			</DialogActions>
		</Dialog>
	);
}
