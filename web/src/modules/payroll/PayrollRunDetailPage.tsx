import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import TextField from "@mui/material/TextField";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import {
	discardPayrollRun,
	approvePayrollRun,
	getPayrollRun,
	markPayrollRunPaid,
	recalculatePayrollRun,
	returnPayrollRun,
	submitPayrollRun,
	settlementText,
	startPayrollCorrection,
	type PayrollRunResponse,
	type PayrollTotals,
} from "../../api/payroll";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { BulkSalaryStructureDialog } from "./BulkSalaryStructureDialog";
import { SkippedStaffList } from "./SkippedStaffList";
import { PaymentDialog, type PaymentFormValue } from "./PaymentDialog";
import { money, monthLabel, runStatusColor } from "./format";

function when(at: string | null): string {
	return at ? new Date(at).toLocaleString() : "";
}

function TotalsRow({ label, totals }: { label: string; totals: PayrollTotals }) {
	return (
		<TableRow>
			<TableCell>{label}</TableCell>
			<TableCell align="right">{totals.count}</TableCell>
			<TableCell align="right">{money(totals.gross)}</TableCell>
			<TableCell align="right">{money(totals.deductions)}</TableCell>
			<TableCell align="right">{money(totals.net)}</TableCell>
		</TableRow>
	);
}

/** Per-run breakdown (#224): teacher vs. other-staff totals, every payslip, and the run's lifecycle actions. */
export function PayrollRunDetailPage() {
	const { runId } = useParams();
	const navigate = useNavigate();
	const successStamp = useSuccessStamp();
	const [run, setRun] = useState<PayrollRunResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// Which dialog is open: return needs a note, self-approval needs a plain confirmation.
	const [dialog, setDialog] = useState<"return" | "approve" | null>(null);
	const [dialogText, setDialogText] = useState("");
	const [payDialogOpen, setPayDialogOpen] = useState(false);
	const [bulkOpen, setBulkOpen] = useState(false);

	useEffect(() => {
		// A different run id must not keep showing the previous run (or its error) while loading.
		let cancelled = false;
		setRun(null);
		setError(null);
		getPayrollRun(Number(runId))
			.then((loaded) => {
				if (!cancelled) setRun(loaded);
			})
			.catch((err) => {
				if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load payroll run");
			});
		return () => {
			cancelled = true;
		};
	}, [runId]);

	async function act(action: () => Promise<PayrollRunResponse | void>, after?: (result: PayrollRunResponse | void) => void) {
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			after?.(await action());
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Action failed");
		} finally {
			setBusy(false);
		}
	}

	function openDialog(kind: "return" | "approve") {
		setDialogText("");
		setError(null);
		setDialog(kind);
	}

	async function confirmDialog() {
		if (!run || !dialog) return;
		const text = dialogText.trim();
		const kind = dialog;
		if (kind === "return" && !text) return;
		await act(
			() => (kind === "return" ? returnPayrollRun(run.id, text) : approvePayrollRun(run.id)),
			(r) => {
				setRun(r as PayrollRunResponse);
				setDialog(null);
				if (kind === "approve" && (r as PayrollRunResponse).status === "FINALIZED") successStamp.show("Payroll finalized");
			},
		);
	}

	async function confirmPayment(value: PaymentFormValue) {
		if (!run) return;
		await act(
			() =>
				markPayrollRunPaid(run.id, {
					paidOn: value.paidOn,
					mode: value.mode,
					referencePrefix: value.reference || undefined,
					historical: value.historical || undefined,
				}),
			(r) => {
				setRun(r as PayrollRunResponse);
				setPayDialogOpen(false);
			},
		);
	}

	if (!run) return error ? <Alert severity="error">{error}</Alert> : null;

	// The submitter cannot approve their own run unless the second-approver requirement is switched off (then a plain confirm).
	const selfApproving = run.submittedByCurrentUser;
	const canReview = !selfApproving || run.selfApprovalAllowed;

	return (
		<Stack spacing={3}>
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
						<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
							<Tooltip title="Back to payroll">
								<IconButton onClick={() => navigate("/payroll")} aria-label="Back to payroll" sx={{ ml: -1 }}>
									<ArrowBackIcon />
								</IconButton>
							</Tooltip>
							<Typography variant="h6" component="h1">Payroll - {monthLabel(run.payYear, run.payMonth)}</Typography>
							<Chip label={run.status} size="small" color={runStatusColor(run.status)} />
							{run.supersedesRunId && <Chip label="correction" size="small" />}
						</Stack>
						<Can anyOf={["PAYROLL_MANAGE"]}>
							<Stack direction="row" spacing={1}>
								{run.status === "DRAFT" && (
									<>
										<Button color="error" disabled={busy} onClick={() => act(() => discardPayrollRun(run.id), () => navigate("/payroll"))}>
											Discard draft
										</Button>
										<Button disabled={busy} onClick={() => act(() => recalculatePayrollRun(run.id), (r) => setRun(r as PayrollRunResponse))}>
											Recalculate
										</Button>
										<Button variant="contained" disabled={busy} onClick={() => act(() => submitPayrollRun(run.id), (r) => setRun(r as PayrollRunResponse))}>
											Submit for approval
										</Button>
									</>
								)}
								{run.status === "FINALIZED" && run.unpaidCount > 0 && (
									<Button
										variant="contained"
										disabled={busy}
										onClick={() => {
											setError(null);
											setPayDialogOpen(true);
										}}
									>
										Mark all paid
									</Button>
								)}
								{run.status === "FINALIZED" && (
									<Button
										disabled={busy}
										onClick={() =>
											act(() => startPayrollCorrection(run.id), (r) => navigate(`/payroll/runs/${(r as PayrollRunResponse).id}`))
										}
									>
										Start correction run
									</Button>
								)}
							</Stack>
						</Can>
						{run.status === "SUBMITTED" && (
							<Can anyOf={["PAYROLL_APPROVE"]}>
								<Stack direction="row" spacing={1}>
									<Button color="error" disabled={busy} onClick={() => openDialog("return")}>
										Return to draft
									</Button>
									{canReview && (
									<Button
										variant="contained"
										disabled={busy}
										onClick={() =>
											selfApproving ? openDialog("approve") : act(() => approvePayrollRun(run.id), (r) => {
												setRun(r as PayrollRunResponse);
												if ((r as PayrollRunResponse).status === "FINALIZED") successStamp.show("Payroll finalized");
											})
										}
									>
										Approve run
									</Button>
									)}
								</Stack>
							</Can>
						)}
					</Stack>
					{error && <Alert severity="error">{error}</Alert>}
					{run.warnings.map((warning) => (
						<Alert key={warning} severity="warning">
							{warning}
						</Alert>
					))}
					{run.skippedStaff.length > 0 && (
						<Alert
							severity="warning"
							action={
								run.skippedStaff.some((s) => s.reason === "NO_SALARY_STRUCTURE") ? (
									<Can anyOf={["PAYROLL_MANAGE"]}>
										<Button size="small" onClick={() => setBulkOpen(true)}>
											Set up salary structures
										</Button>
									</Can>
								) : undefined
							}
						>
							{run.skippedStaff.length} staff employed this month have no payslip in this run:
							<SkippedStaffList staff={run.skippedStaff} />
							{run.status === "DRAFT" && run.supersedesRunId === null && "Add their salary structures, then Recalculate."}
						</Alert>
					)}
					<BulkSalaryStructureDialog
						open={bulkOpen}
						onClose={() => setBulkOpen(false)}
						preselectedIds={run.skippedStaff.filter((s) => s.reason === "NO_SALARY_STRUCTURE").map((s) => s.staffProfileId)}
						onDone={() => {
							getPayrollRun(Number(runId))
								.then(setRun)
								.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to reload the payroll run"));
						}}
					/>
					{run.status === "DRAFT" && run.returnNote && (
						<Alert severity="warning">Returned for changes: {run.returnNote}</Alert>
					)}
					{run.status === "DRAFT" && (
						<Alert severity="info">
							Draft - open a payslip to add an adjustment (e.g. unpaid leave). Submit it for approval when ready; approving locks every payslip, and corrections then go through a correction run.
						</Alert>
					)}
					{run.status === "SUBMITTED" && (
						<Alert severity="info">
							Submitted for approval - payslips are read-only until the run is approved or returned.
							{selfApproving && !run.selfApprovalAllowed && " You submitted this run, so someone else must approve it."}
						</Alert>
					)}
					{run.submittedAt && (
						<Typography variant="body2" color="text.secondary">
							Submitted by user #{run.submittedBy} on {when(run.submittedAt)}
							{run.approvedAt && ` - approved by user #${run.approvedBy} on ${when(run.approvedAt)}`}
						</Typography>
					)}
					{run.status === "FINALIZED" && (
						<Typography variant="body2" color="text.secondary">
							Salary paid: {run.paidCount} of {run.payslipCount} payslips
							{run.unpaidCount > 0 ? ` (${run.unpaidCount} unpaid / outstanding)` : ""}
						</Typography>
					)}
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell />
								<TableCell align="right">Payslips</TableCell>
								<TableCell align="right">Gross</TableCell>
								<TableCell align="right">Deductions</TableCell>
								<TableCell align="right">Net</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							<TotalsRow label="Teachers" totals={run.teacherTotals} />
							<TotalsRow label="Other staff" totals={run.staffTotals} />
						</TableBody>
					</Table>
				</Stack>
			</Paper>

			<Paper sx={{ p: 3 }}>
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Staff</TableCell>
							<TableCell>Code</TableCell>
							<TableCell>Designation</TableCell>
							<TableCell align="right">Gross</TableCell>
							<TableCell align="right">Deductions</TableCell>
							<TableCell align="right">Net</TableCell>
							{run.status === "FINALIZED" && <TableCell>Payment</TableCell>}
						</TableRow>
					</TableHead>
					<TableBody>
						{run.payslips.map((slip) => (
							<TableRow key={slip.id} hover>
								<TableCell>
									<Link component={RouterLink} to={`/payroll/payslips/${slip.id}`}>
										{slip.staffName}
									</Link>
									{slip.netPay < 0 && <Chip label="negative net" size="small" color="error" sx={{ ml: 1 }} />}
									{slip.calendarDays != null && slip.payableDays != null && slip.payableDays < slip.calendarDays && (
										<Chip label={`Payable days ${slip.payableDays} / ${slip.calendarDays}`} size="small" sx={{ ml: 1 }} />
									)}
									{(slip.unpaidDays ?? 0) > 0 && <Chip label={`LOP ${slip.unpaidDays}`} size="small" color="warning" sx={{ ml: 1 }} />}
									{slip.arrearsAmount > 0 && (
										<Tooltip title={`Includes arrears of ${money(slip.arrearsAmount)} - open the payslip for the month-by-month breakdown`}>
											<Chip label="Arrears" size="small" color="info" sx={{ ml: 1 }} />
										</Tooltip>
									)}
								</TableCell>
								<TableCell>{slip.employeeCode}</TableCell>
								<TableCell>{slip.designationName}</TableCell>
								<TableCell align="right">{money(slip.grossEarnings)}</TableCell>
								<TableCell align="right">{money(slip.totalDeductions)}</TableCell>
								<TableCell align="right">{money(slip.netPay)}</TableCell>
								{run.status === "FINALIZED" && (
									<TableCell>
										<Chip
											label={slip.paymentStatus === "PAID" ? `Paid${slip.paidOn ? ` ${slip.paidOn}` : ""}` : "Unpaid"}
											size="small"
											color={slip.paymentStatus === "PAID" ? "success" : "default"}
										/>
										{settlementText(slip, money) && (
											<Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
												{settlementText(slip, money)}
											</Typography>
										)}
									</TableCell>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
				{run.payslips.length === 0 && <Alert severity="info">No staff had a salary structure in force for this month.</Alert>}
			</Paper>
			{payDialogOpen && (
				<PaymentDialog
					title={`Mark all outstanding payslips paid (${run.unpaidCount})`}
					bulk
					error={error}
					busy={busy}
					onCancel={() => setPayDialogOpen(false)}
					onSubmit={confirmPayment}
				/>
			)}
			<Dialog open={dialog !== null} onClose={() => setDialog(null)} fullWidth maxWidth="sm">
				<DialogTitle>{dialog === "return" ? "Return to draft" : "Approve your own run"}</DialogTitle>
				<DialogContent>
					{error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
					{dialog === "return" ? (
						<TextField
							autoFocus
							fullWidth
							multiline
							minRows={2}
							margin="dense"
							label="Note for the preparer"
							value={dialogText}
							onChange={(event) => setDialogText(event.target.value)}
							slotProps={{ htmlInput: { maxLength: 500 } }}
						/>
					) : (
						<Typography>You submitted this run. Approve it yourself and lock every payslip?</Typography>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialog(null)}>Cancel</Button>
					<Button variant="contained" disabled={busy || (dialog === "return" && !dialogText.trim())} onClick={confirmDialog}>
						{dialog === "return" ? "Return" : "Approve"}
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
