import { useState } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import type { CategoryResponse, ExpenseRequest, PaymentMode } from "../api/finance";
import { PAYMENT_MODE_LABEL, PAYMENT_MODES } from "./financeUtils";

/** Values the dialog starts from: an existing expense, a due-this-month draft, or blank. */
export interface ExpenseFormInitial {
	expenseDate?: string;
	categoryId?: number;
	vendor?: string;
	amountExclGst?: number;
	gstPaid?: number;
	paymentMode?: PaymentMode;
	reference?: string | null;
	note?: string | null;
	repeatsMonthly?: boolean;
	seriesId?: number | null;
}

export function ExpenseDialog({
	title,
	initial,
	categories,
	submitLabel,
	onSubmit,
	onClose,
}: {
	title: string;
	initial: ExpenseFormInitial;
	/** Active categories, plus the expense's own category if it has since been deactivated. */
	categories: CategoryResponse[];
	submitLabel: string;
	onSubmit: (request: ExpenseRequest) => Promise<void>;
	onClose: () => void;
}) {
	const today = new Date().toISOString().slice(0, 10);
	const [expenseDate, setExpenseDate] = useState(initial.expenseDate ?? today);
	const [categoryId, setCategoryId] = useState<number | "">(initial.categoryId ?? "");
	const [vendor, setVendor] = useState(initial.vendor ?? "");
	const [amount, setAmount] = useState(initial.amountExclGst !== undefined ? String(initial.amountExclGst) : "");
	const [gst, setGst] = useState(String(initial.gstPaid ?? 0));
	const [mode, setMode] = useState<PaymentMode>(initial.paymentMode ?? "BANK_TRANSFER");
	const [reference, setReference] = useState(initial.reference ?? "");
	const [note, setNote] = useState(initial.note ?? "");
	const [repeats, setRepeats] = useState(initial.repeatsMonthly ?? false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit() {
		const amountValue = Number(amount);
		const gstValue = Number(gst === "" ? 0 : gst);
		if (categoryId === "") return setError("Pick a category");
		if (!vendor.trim()) return setError("Enter who you paid");
		if (!(amountValue > 0)) return setError("Amount (excl. GST) must be more than 0");
		if (!(gstValue >= 0)) return setError("GST paid cannot be negative");
		setError(null);
		setSaving(true);
		try {
			await onSubmit({
				expenseDate,
				categoryId,
				vendor: vendor.trim(),
				amountExclGst: amountValue,
				gstPaid: gstValue,
				paymentMode: mode,
				reference: reference.trim() || null,
				note: note.trim() || null,
				repeatsMonthly: repeats,
				...(initial.seriesId != null ? { seriesId: initial.seriesId } : {}),
			});
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not save the expense");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm">
			<DialogTitle>{title}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ pt: 1 }}>
					<TextField label="Date" type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					<TextField select label="Category" value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
						{categories.map((c) => (
							<MenuItem key={c.id} value={c.id}>
								{c.name}
							</MenuItem>
						))}
					</TextField>
					<TextField label="Paid to (vendor)" value={vendor} onChange={(e) => setVendor(e.target.value)} />
					<Stack direction="row" spacing={2}>
						<TextField fullWidth label="Amount (excl. GST) ₹" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
						<TextField fullWidth label="GST paid ₹" type="number" value={gst} onChange={(e) => setGst(e.target.value)} />
					</Stack>
					<TextField select label="Paid by" value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
						{PAYMENT_MODES.map((m) => (
							<MenuItem key={m} value={m}>
								{PAYMENT_MODE_LABEL[m]}
							</MenuItem>
						))}
					</TextField>
					<TextField label="Reference (bill or transaction no.)" value={reference} onChange={(e) => setReference(e.target.value)} />
					<TextField label="Note" multiline minRows={2} value={note} onChange={(e) => setNote(e.target.value)} />
					<FormControlLabel control={<Switch checked={repeats} onChange={(e) => setRepeats(e.target.checked)} />} label="Repeats monthly" />
					{error && <span role="alert" style={{ color: "#d32f2f" }}>{error}</span>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button variant="contained" onClick={submit} disabled={saving}>
					{submitLabel}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
