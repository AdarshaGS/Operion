import { useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { resetPayslipUnpaidDays, setPayslipUnpaidDays, type PayslipResponse } from "../../api/payroll";

interface UnpaidDaysControlsProps {
	payslip: PayslipResponse;
	onChanged: (payslip: PayslipResponse) => void;
}

/**
 * "Adjust unpaid days" and "Reset to automatic" for a payslip. Offered only to PAYROLL_MANAGE and only while the run is a
 * DRAFT (the server enforces both). The upper bound is the days the person is employed in the month, i.e. payable + unpaid.
 */
export function UnpaidDaysControls({ payslip, onChanged }: UnpaidDaysControlsProps) {
	const [open, setOpen] = useState(false);
	const [value, setValue] = useState("");
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	if (payslip.runStatus !== "DRAFT") return null;
	const maxDays = (payslip.payableDays ?? payslip.calendarDays ?? 0) + (payslip.unpaidDays ?? 0);

	function openDialog() {
		setValue(String(payslip.unpaidDays ?? 0));
		setNote("");
		setError(null);
		setOpen(true);
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			onChanged(await setPayslipUnpaidDays(payslip.id, { unpaidDays: Number(value), note }));
			setOpen(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to adjust unpaid days");
		} finally {
			setBusy(false);
		}
	}

	async function reset() {
		setError(null);
		try {
			onChanged(await resetPayslipUnpaidDays(payslip.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to reset unpaid days");
		}
	}

	return (
		<Can anyOf={["PAYROLL_MANAGE"]}>
			<Button size="small" onClick={openDialog}>
				Adjust unpaid days
			</Button>
			{payslip.unpaidDaysSource === "MANUAL" && (
				<Button size="small" onClick={reset}>
					Reset to automatic
				</Button>
			)}
			{error && !open && <Alert severity="error">{error}</Alert>}
			<Dialog open={open} onClose={() => setOpen(false)} component="form" onSubmit={submit} fullWidth maxWidth="xs">
				<DialogTitle>Adjust unpaid days</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <Alert severity="error">{error}</Alert>}
						<TextField
							label="Unpaid days"
							type="number"
							value={value}
							onChange={(e) => setValue(e.target.value)}
							required
							slotProps={{ htmlInput: { min: 0, max: maxDays, step: 0.5 } }}
							helperText={`0 to ${maxDays}, in steps of 0.5. Pay is reduced in proportion; this replaces the automatic figure.`}
						/>
						<TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} required slotProps={{ htmlInput: { maxLength: 255 } }} />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={busy || !note.trim()}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Can>
	);
}
