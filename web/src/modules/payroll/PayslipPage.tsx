import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PrintIcon from "@mui/icons-material/Print";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import {
	addPayslipAdjustment,
	getPayslip,
	markPayslipPaid,
	markPayslipUnpaid,
	removePayslipAdjustment,
	type ComponentType,
	type PayslipResponse,
} from "../../api/payroll";
import { PaymentDialog, type PaymentFormValue } from "./PaymentDialog";
import { PayslipView } from "./PayslipView";
import { UnpaidDaysControls } from "./UnpaidDaysControls";

/** Admin payslip view. While the run is DRAFT an adjustment line (unpaid leave, recovery, bonus) can be
 * added/removed; once finalized the payslip is locked and this is a read-only, printable record. */
export function PayslipPage() {
	const { payslipId } = useParams();
	const navigate = useNavigate();
	const [payslip, setPayslip] = useState<PayslipResponse | null>(null);
	const [label, setLabel] = useState("");
	const [type, setType] = useState<ComponentType>("DEDUCTION");
	const [amount, setAmount] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [payDialogOpen, setPayDialogOpen] = useState(false);

	useEffect(() => {
		// A different payslip id must not keep showing the previous payslip (or its error) while loading.
		let cancelled = false;
		setPayslip(null);
		setError(null);
		getPayslip(Number(payslipId))
			.then((loaded) => {
				if (!cancelled) setPayslip(loaded);
			})
			.catch((err) => {
				if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load payslip");
			});
		return () => {
			cancelled = true;
		};
	}, [payslipId]);

	async function handleAdd(event: FormEvent) {
		event.preventDefault();
		if (!payslip) return;
		setError(null);
		try {
			setPayslip(await addPayslipAdjustment(payslip.id, { label, type, amount: Number(amount) }));
			setLabel("");
			setAmount("");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to add adjustment");
		}
	}

	async function handleRemove(lineId: number) {
		setError(null);
		try {
			setPayslip(await removePayslipAdjustment(lineId));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to remove adjustment");
		}
	}

	async function handlePay(value: PaymentFormValue) {
		if (!payslip || !value.mode) return;
		setError(null);
		try {
			setPayslip(await markPayslipPaid(payslip.id, { paidOn: value.paidOn, mode: value.mode, reference: value.reference || undefined }));
			setPayDialogOpen(false);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to record payment");
		}
	}

	async function handleUndoPayment() {
		if (!payslip) return;
		setError(null);
		try {
			setPayslip(await markPayslipUnpaid(payslip.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to undo payment");
		}
	}

	// One level up is the payroll run this payslip belongs to; /payroll while the payslip (and its run id) is unknown.
	const backPath = payslip ? `/payroll/runs/${payslip.payrollRunId}` : "/payroll";
	const backLabel = payslip ? "Back to payroll run" : "Back to payroll";
	const backRow = (
		<Stack className="no-print" direction="row" spacing={1} sx={{ alignItems: "center" }}>
			<Tooltip title={backLabel}>
				<IconButton onClick={() => navigate(backPath)} aria-label={backLabel} sx={{ ml: -1 }}>
					<ArrowBackIcon />
				</IconButton>
			</Tooltip>
			<Typography variant="h4" component="h1">
				Payslip
			</Typography>
		</Stack>
	);

	if (!payslip) return error ? <Stack spacing={3}>{backRow}<Alert severity="error">{error}</Alert></Stack> : null;
	const draft = payslip.runStatus === "DRAFT";

	return (
		<Stack spacing={3}>
			{backRow}
			{error && <Alert severity="error">{error}</Alert>}
			<PayslipView
				payslip={payslip}
				pdfPath={`/api/v1/payroll/payslips/${payslip.id}/pdf`}
				tdsWorkingPath={`/api/v1/payroll/payslips/${payslip.id}/tds-working`}
				unpaidActions={<UnpaidDaysControls payslip={payslip} onChanged={setPayslip} />}
				paymentActions={
					<Can anyOf={["PAYROLL_MANAGE"]}>
						{payslip.paymentStatus === "PAID" ? (
							<Button size="small" color="error" onClick={handleUndoPayment}>
								Undo payment
							</Button>
						) : (
							<Button size="small" variant="outlined" onClick={() => setPayDialogOpen(true)}>
								Record payment
							</Button>
						)}
					</Can>
				}
				lineAction={
					draft
						? (line) =>
								line.source === "ADJUSTMENT" ? (
									<Can anyOf={["PAYROLL_MANAGE"]}>
										<Button size="small" color="error" onClick={() => handleRemove(line.id)}>
											Remove
										</Button>
									</Can>
								) : null
						: undefined
				}
			/>
			<Stack direction="row">
				<Button startIcon={<PrintIcon />} onClick={() => window.print()}>
					Print
				</Button>
			</Stack>
			{payDialogOpen && (
				<PaymentDialog title="Record salary payment" error={error} onCancel={() => setPayDialogOpen(false)} onSubmit={handlePay} />
			)}
			{draft && (
				<Can anyOf={["PAYROLL_MANAGE"]}>
					<Paper sx={{ p: 3 }} component="form" onSubmit={handleAdd}>
						<Stack spacing={2}>
							<Typography variant="h6">Add adjustment</Typography>
							<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 2 }}>
								<TextField label="Label" value={label} onChange={(e) => setLabel(e.target.value)} required sx={{ minWidth: 220 }} />
								<TextField select label="Type" value={type} onChange={(e) => setType(e.target.value as ComponentType)} sx={{ minWidth: 150 }}>
									<MenuItem value="EARNING">Earning</MenuItem>
									<MenuItem value="DEDUCTION">Deduction</MenuItem>
								</TextField>
								<TextField
									label="Amount"
									type="number"
									value={amount}
									onChange={(e) => setAmount(e.target.value)}
									required
									slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
									sx={{ width: 160 }}
								/>
								<Button type="submit" variant="contained">
									Add
								</Button>
							</Stack>
						</Stack>
					</Paper>
				</Can>
			)}
		</Stack>
	);
}
