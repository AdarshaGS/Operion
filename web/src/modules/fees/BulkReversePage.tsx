import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { ApiError } from "../../api/client";
import { listFeeApprovers, type FeeApproverResponse } from "../../api/feeApprovers";
import { getFeeOverview } from "../../api/feeOverview";
import { cancelPayment, listHeldPayments, type HeldPaymentResponse } from "../../api/payments";
import { refundInFull } from "../../api/refunds";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { todayIso } from "../../layout/selectedDate";
import { bulkTargetFromParams, type CollectFeeState } from "./collectFeeLink";
import { currency } from "./money";
import { paymentMethodLabel } from "./paymentMethodLabel";

const TEXT = {
	refund: {
		title: "Refund payments",
		permission: "You don't have permission to refund payments.",
		warning: "Use this when money is given back to parents. It records the refund only; return the money yourself, online payments through the gateway.",
		verb: "Refund",
		busy: "Refunding…",
		done: "Refunded",
		stamp: "refunded",
	},
	cancel: {
		title: "Cancel payments",
		permission: "You don't have permission to cancel payments.",
		warning: "Use this for payments entered by mistake. The invoices become unpaid again and the receipts are marked cancelled. No money is returned.",
		verb: "Cancel",
		busy: "Cancelling…",
		done: "Cancelled",
		stamp: "of payments cancelled",
	},
};

interface Line {
	key: string;
	enrollmentId: number;
	studentName: string;
	classLabel: string;
	payment: HeldPaymentResponse;
	amount: number;
	included: boolean;
	done: boolean;
	error: string | null;
}

const sum = (lines: Line[]) => lines.reduce((total, line) => total + Math.round(line.amount * 100), 0) / 100;
const count = (n: number) => `${n} ${n === 1 ? "payment" : "payments"}`;

/** Refunds or cancels several students' payments. Nothing is ticked to begin with: a student can have many payments,
 * and neither action can be undone. Each payment is a request of its own, so one failing leaves the others done. */
export function BulkReversePage({ action }: { action: "refund" | "cancel" }) {
	const navigate = useNavigate();
	const state = useLocation().state as CollectFeeState | null;
	const [params] = useSearchParams();
	const target = bulkTargetFromParams(params);
	const targetKey = target ? `${target.academicYearId}:${target.studentEnrollmentIds.join(",")}` : "";
	// Reducing an invoice is an adjustment, so it needs that permission too (the server checks it).
	const canAdjust = useCan("FEE_ADJUSTMENT_MANAGE");
	const allowed = useCan(action === "refund" ? "FEE_REFUND_APPROVE" : "FEE_PAYMENT_CANCEL");
	const successStamp = useSuccessStamp();
	const text = TEXT[action];

	const [lines, setLines] = useState<Line[] | null>(null);
	const [approvers, setApprovers] = useState<FeeApproverResponse[]>([]);
	const [approver, setApprover] = useState<FeeApproverResponse | null>(null);
	const [reason, setReason] = useState("");
	const [stillOwed, setStillOwed] = useState<"yes" | "no" | "">("");
	const [error, setError] = useState<string | null>(null);
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);

	useEffect(() => {
		if (!target || !allowed) return;
		let cancelled = false;
		(async () => {
			const wanted = new Set(target.studentEnrollmentIds);
			const students = (await getFeeOverview(target.academicYearId)).ledger.filter((row) => wanted.has(row.studentEnrollmentId));
			const loaded = await Promise.all(students.map(async (student) => ({ student, payments: await listHeldPayments(student.studentEnrollmentId) })));
			if (cancelled) return;
			const next: Line[] = [];
			for (const { student, payments } of loaded) {
				for (const payment of payments) {
					// Cancelling reverses the whole payment, so one that covers two ticked siblings is listed once, under both names.
					const listed = action === "cancel" ? next.find((line) => line.payment.paymentId === payment.paymentId) : undefined;
					if (listed) {
						listed.studentName += `, ${student.studentName}`;
						continue;
					}
					next.push({
						key: `${payment.paymentId}:${student.studentEnrollmentId}`,
						enrollmentId: student.studentEnrollmentId,
						studentName: student.studentName,
						classLabel: student.classLabel,
						payment,
						amount: action === "cancel" ? payment.paymentRemaining : payment.remaining,
						included: false,
						done: false,
						error: null,
					});
				}
			}
			setLines(next);
		})().catch((err) => {
			if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load the students' payments");
		});
		listFeeApprovers()
			.then((list) => !cancelled && setApprovers(list))
			.catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "Failed to load the approvers"));
		return () => {
			cancelled = true;
		};
		// `target` is rebuilt on every render; its key says when it really changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [targetKey, allowed, action]);

	if (!target) return <Navigate to="/fees" replace />;

	const goBack = () => navigate(state?.backTo ?? "/fees");
	const open = (lines ?? []).filter((line) => !line.done);
	const chosen = open.filter((line) => line.included);
	const doneCount = (lines ?? []).length - open.length;
	const failures = open.filter((line) => line.error).length;
	const ready = chosen.length > 0 && reason.trim() !== "" && approver !== null && (action === "cancel" || stillOwed !== "");

	function update(key: string, change: Partial<Line>) {
		setLines((current) => (current ?? []).map((line) => (line.key === key ? { ...line, ...change } : line)));
	}

	async function run() {
		if (!ready || !approver || submitting.current) return;
		submitting.current = true;
		setConfirming(false);
		setBusy(true);
		const succeeded: Line[] = [];
		for (const line of chosen) {
			try {
				if (action === "refund") {
					await refundInFull({
						paymentId: line.payment.paymentId,
						studentEnrollmentId: line.enrollmentId,
						expectedAmount: line.amount,
						reason: reason.trim(),
						approvedBy: approver.userId,
						refundDate: todayIso(),
						stillOwed: stillOwed === "yes",
					});
				} else {
					await cancelPayment(line.payment.paymentId, reason.trim(), approver.userId);
				}
				succeeded.push(line);
				update(line.key, { done: true, error: null });
			} catch (err) {
				// Trying again is safe: the server refuses a payment that is already refunded or cancelled.
				update(line.key, { included: false, error: err instanceof ApiError ? err.message : "No answer from the server. Tick it to try again." });
			}
		}
		submitting.current = false;
		setBusy(false);
		if (succeeded.length > 0) successStamp.show(`${currency(sum(succeeded))} ${text.stamp}`);
		if (succeeded.length === chosen.length) {
			navigate(state?.backTo ?? "/fees", { replace: true });
			window.scrollTo(0, 0);
		}
	}

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Tooltip title="Back">
					<IconButton onClick={goBack} disabled={busy} aria-label="Back" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h6" component="h1">
					{text.title}
				</Typography>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}
			{!allowed && <Alert severity="info">{text.permission}</Alert>}
			{lines?.length === 0 && <Alert severity="info">The selected students have no payments to {action}.</Alert>}
			{!busy && failures > 0 && (
				<Alert severity="warning">
					{doneCount} done, {failures} not done. Tick a payment to try again.
				</Alert>
			)}

			{lines && lines.length > 0 && (
				<Paper
					component="form"
					onSubmit={(event: FormEvent) => {
						event.preventDefault();
						if (ready && !busy) setConfirming(true);
					}}
					sx={{ p: 3 }}
				>
					<Stack spacing={3}>
						<Alert severity="warning">{text.warning}</Alert>

						<TableContainer>
							<Table aria-label={`Payments to ${action}`}>
								<TableHead>
									<TableRow>
										<TableCell padding="checkbox">
											<Checkbox
												checked={open.length > 0 && chosen.length === open.length}
												indeterminate={chosen.length > 0 && chosen.length < open.length}
												disabled={busy || open.length === 0}
												onChange={() => {
													const included = chosen.length !== open.length;
													setLines(lines.map((line) => (line.done ? line : { ...line, included })));
												}}
												slotProps={{ input: { "aria-label": "Select all payments" } }}
											/>
										</TableCell>
										<TableCell>Student</TableCell>
										<TableCell>Class</TableCell>
										<TableCell>Receipt #</TableCell>
										<TableCell>Date</TableCell>
										<TableCell>Method</TableCell>
										<TableCell align="right">Amount</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{lines.map((line) => (
										<TableRow key={line.key}>
											<TableCell padding="checkbox">
												<Checkbox
													checked={line.included}
													disabled={busy || line.done}
													onChange={() => update(line.key, { included: !line.included })}
													slotProps={{ input: { "aria-label": `${text.verb} ${line.payment.receiptNumber} of ${line.studentName}` } }}
												/>
											</TableCell>
											<TableCell>
												{line.studentName}
												{line.done && <Chip size="small" color="success" label={text.done} sx={{ ml: 1 }} />}
												{line.payment.shared && (
													<Typography variant="body2" color="text.secondary">
														{action === "cancel" ? "Also paid for another student, whose fees become unpaid too" : "Also paid for another student; only this student's part is refunded"}
													</Typography>
												)}
												{line.error && (
													<Typography variant="body2" color="error">
														{line.error}
													</Typography>
												)}
											</TableCell>
											<TableCell>{line.classLabel}</TableCell>
											<TableCell>{line.payment.receiptNumber}</TableCell>
											<TableCell>{line.payment.paymentDate}</TableCell>
											<TableCell>{paymentMethodLabel(line.payment.paymentMethod)}</TableCell>
											<TableCell align="right">{currency(line.amount)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>

						{action === "refund" && (
							<FormControl required disabled={busy}>
								<FormLabel id="bulk-still-owed">Do the students still owe these amounts?</FormLabel>
								<RadioGroup aria-labelledby="bulk-still-owed" value={stillOwed} onChange={(e) => setStillOwed(e.target.value as "yes" | "no")}>
									<FormControlLabel value="no" disabled={busy || !canAdjust} control={<Radio size="small" />} label="No, reduce their invoices" />
									<FormControlLabel value="yes" control={<Radio size="small" />} label="Yes, they will pay again" />
								</RadioGroup>
								{!canAdjust && <FormHelperText>Reducing invoices needs permission to adjust them.</FormHelperText>}
							</FormControl>
						)}

						<Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
							<TextField
								label="Reason"
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								disabled={busy}
								required
								slotProps={{ htmlInput: { maxLength: 255 } }}
							/>
							<Autocomplete
								options={approvers}
								getOptionLabel={(option) => option.name}
								isOptionEqualToValue={(option, value) => option.userId === value.userId}
								value={approver}
								onChange={(_, value) => setApprover(value)}
								disabled={busy}
								renderInput={(inputProps) => <TextField {...inputProps} label="Approved by" required />}
							/>
						</Box>

						<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
							<Typography sx={{ mr: "auto" }}>
								{count(chosen.length)} · {currency(sum(chosen))}
							</Typography>
							<Button onClick={goBack} disabled={busy}>
								{doneCount > 0 ? "Done" : "Back"}
							</Button>
							<Button type="submit" variant="contained" color="error" disabled={busy || !ready}>
								{busy ? text.busy : text.title}
							</Button>
						</Stack>
					</Stack>
				</Paper>
			)}

			<Dialog open={confirming} onClose={() => setConfirming(false)} fullWidth maxWidth="xs">
				<DialogTitle>
					{text.verb} {count(chosen.length)}?
				</DialogTitle>
				<DialogContent>
					<Typography>{currency(sum(chosen))} in total. This can't be undone.</Typography>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setConfirming(false)}>Go back</Button>
					<Button variant="contained" color="error" onClick={run}>
						Yes, {text.verb.toLowerCase()}
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
