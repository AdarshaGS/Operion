import { useState } from "react";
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
import type { PaymentMode } from "../../api/payroll";
import { PAYMENT_MODE_LABELS, todayIso } from "./format";

export interface PaymentFormValue {
	paidOn: string;
	mode: PaymentMode | null;
	/** Single payslip: the reference. Whole run: a prefix (the employee code is appended). */
	reference: string;
	historical: boolean;
}

interface PaymentDialogProps {
	title: string;
	/** Whole-run mode: reference is a prefix and the "historical run" option is offered. */
	bulk?: boolean;
	error?: string | null;
	busy?: boolean;
	onCancel: () => void;
	onSubmit: (value: PaymentFormValue) => void;
}

/** Date / mode / reference form for recording salary payment, for one payslip or a whole finalized run. */
export function PaymentDialog({ title, bulk = false, error, busy = false, onCancel, onSubmit }: PaymentDialogProps) {
	const [paidOn, setPaidOn] = useState(todayIso());
	const [mode, setMode] = useState<PaymentMode>("BANK_TRANSFER");
	const [reference, setReference] = useState("");
	const [historical, setHistorical] = useState(false);

	return (
		<Dialog open onClose={onCancel} fullWidth maxWidth="sm">
			<DialogTitle>{title}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField
						label="Paid on"
						type="date"
						value={paidOn}
						onChange={(event) => setPaidOn(event.target.value)}
						required
						slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
					/>
					<TextField
						select
						label="Payment mode"
						value={mode}
						onChange={(event) => setMode(event.target.value as PaymentMode)}
						disabled={bulk && historical}
						helperText={bulk && historical ? "Not recorded for historical runs" : undefined}
					>
						{(Object.keys(PAYMENT_MODE_LABELS) as PaymentMode[]).map((key) => (
							<MenuItem key={key} value={key}>
								{PAYMENT_MODE_LABELS[key]}
							</MenuItem>
						))}
					</TextField>
					{!(bulk && historical) && (
						<TextField
							label={bulk ? "Reference prefix (optional)" : "Reference (optional)"}
							value={reference}
							onChange={(event) => setReference(event.target.value)}
							helperText={bulk ? "The employee code is appended per payslip, e.g. APR-EMP-1" : "Bank transaction id, cheque number, etc."}
							slotProps={{ htmlInput: { maxLength: bulk ? 80 : 100 } }}
						/>
					)}
					{bulk && (
						<FormControlLabel
							control={<Checkbox checked={historical} onChange={(event) => setHistorical(event.target.checked)} />}
							label="This run was paid before payment recording existed (mode unknown)"
						/>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onCancel}>Cancel</Button>
				<Button
					variant="contained"
					disabled={busy || !paidOn}
					onClick={() => onSubmit({ paidOn, mode: bulk && historical ? null : mode, reference: bulk && historical ? "" : reference.trim(), historical: bulk && historical })}
				>
					{bulk ? "Mark all paid" : "Record payment"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
