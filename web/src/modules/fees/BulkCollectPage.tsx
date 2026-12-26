import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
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
import { getFeeOverview, type FeeLedgerRow } from "../../api/feeOverview";
import { listInvoices, type InvoiceResponse } from "../../api/invoices";
import { recordPayment } from "../../api/payments";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { todayIso } from "../../layout/selectedDate";
import { allocatePayment, outstandingTotal } from "./allocatePayment";
import { bulkTargetFromParams, type CollectFeeState } from "./collectFeeLink";
import { currency } from "./money";
import { RECORDABLE_METHOD_LABEL, REFERENCE_LABEL } from "./paymentMethodLabel";

interface Line {
	student: FeeLedgerRow;
	/** Unpaid invoices only. */
	invoices: InvoiceResponse[];
	included: boolean;
	amount: string;
	reference: string;
	bankName: string;
	/** Set once this student's payment is recorded; the line is then final. */
	receiptNumber: string | null;
	error: string | null;
}

const unpaid = async (enrollmentId: number) => (await listInvoices(enrollmentId)).filter((i) => i.outstanding > 0);

/** Collects from several students in one go. Each student gets a payment and receipt of their own, so one family's
 * receipt never shows another's child, and one student failing leaves the others recorded. */
export function BulkCollectPage() {
	const navigate = useNavigate();
	const state = useLocation().state as CollectFeeState | null;
	const [params] = useSearchParams();
	const target = bulkTargetFromParams(params);
	const targetKey = target ? `${target.academicYearId}:${target.studentEnrollmentIds.join(",")}` : "";
	const canCollect = useCan("FEE_COLLECT");
	const successStamp = useSuccessStamp();

	const [lines, setLines] = useState<Line[] | null>(null);
	const [settledCount, setSettledCount] = useState(0);
	const [method, setMethod] = useState("CASH");
	const [date, setDate] = useState(todayIso);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);

	useEffect(() => {
		if (!target || !canCollect) return;
		let cancelled = false;
		(async () => {
			const wanted = new Set(target.studentEnrollmentIds);
			const students = (await getFeeOverview(target.academicYearId)).ledger.filter((row) => wanted.has(row.studentEnrollmentId));
			const loaded = await Promise.all(students.map(async (student) => ({ student, invoices: await unpaid(student.studentEnrollmentId) })));
			if (cancelled) return;
			const owing = loaded.filter((l) => l.invoices.length > 0);
			setSettledCount(loaded.length - owing.length);
			setLines(
				owing.map((l) => ({
					...l, included: true, amount: String(outstandingTotal(l.invoices)), reference: "", bankName: "", receiptNumber: null, error: null,
				})),
			);
		})().catch((err) => {
			if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load the students' fees");
		});
		return () => {
			cancelled = true;
		};
		// `target` is rebuilt on every render; its key says when it really changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [targetKey, canCollect]);

	if (!target) return <Navigate to="/fees" replace />;

	const goBack = () => navigate(state?.backTo ?? "/fees");
	const due = (line: Line) => outstandingTotal(line.invoices);
	const tooMuch = (line: Line) => Number(line.amount) > due(line);
	const paying = (lines ?? []).filter((line) => line.included && !line.receiptNumber);
	const total = paying.reduce((sum, line) => sum + Math.round((Number(line.amount) || 0) * 100), 0) / 100;
	const lineReady = (line: Line) =>
		!tooMuch(line) &&
		allocatePayment(Number(line.amount) || 0, line.invoices).length > 0 &&
		(method !== "CHEQUE" || (line.reference.trim() !== "" && line.bankName.trim() !== ""));
	const ready = paying.length > 0 && date !== "" && paying.every(lineReady);

	function update(enrollmentId: number, change: Partial<Line>) {
		setLines((current) => (current ?? []).map((line) => (line.student.studentEnrollmentId === enrollmentId ? { ...line, ...change } : line)));
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!ready || submitting.current) return;
		submitting.current = true;
		setBusy(true);
		let received = 0;
		let failed = 0;
		// One at a time: receipts are numbered in the order shown, and a failure is pinned to its own student.
		for (const line of paying) {
			const id = line.student.studentEnrollmentId;
			try {
				const payment = await recordPayment({
					academicYearId: line.student.academicYearId,
					amount: Number(line.amount),
					paymentMethod: method,
					paymentDate: date,
					remarks: null,
					allocations: allocatePayment(Number(line.amount), line.invoices),
					paymentReference: method === "CASH" ? null : line.reference.trim() || null,
					paymentBankName: method === "CHEQUE" ? line.bankName.trim() : null,
				});
				received += Math.round(payment.amount * 100);
				update(id, { receiptNumber: payment.receiptNumber, error: null });
			} catch (err) {
				failed += 1;
				// Left unticked: after a lost connection the payment may exist, so trying again has to be a deliberate choice.
				update(id, {
					included: false,
					error: err instanceof ApiError ? err.message : "No answer from the server. Check this student's payment history before trying again.",
				});
				// What they owe may have changed since the page loaded.
				await unpaid(id)
					.then((invoices) => update(id, { invoices, amount: invoices.length > 0 ? String(outstandingTotal(invoices)) : "" }))
					.catch(() => {});
			}
		}
		submitting.current = false;
		setBusy(false);
		if (received > 0) successStamp.show(`${currency(received / 100)} received`);
		if (failed === 0) {
			navigate(state?.backTo ?? "/fees", { replace: true });
			window.scrollTo(0, 0);
		}
	}

	const recorded = (lines ?? []).filter((line) => line.receiptNumber).length;
	const failures = (lines ?? []).filter((line) => line.error).length;

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Tooltip title="Back">
					<IconButton onClick={goBack} disabled={busy} aria-label="Back" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h6" component="h1">
					Collect fees
				</Typography>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}
			{!canCollect && <Alert severity="info">You don't have permission to record payments.</Alert>}
			{settledCount > 0 && (
				<Alert severity="info">
					{settledCount} selected {settledCount === 1 ? "student has" : "students have"} nothing to pay, so {settledCount === 1 ? "isn't" : "aren't"} listed.
				</Alert>
			)}
			{!busy && failures > 0 && (
				<Alert severity="warning">
					{recorded} recorded, {failures} not recorded. Tick a student to try again.
				</Alert>
			)}
			{lines?.length === 0 && settledCount === 0 && <Alert severity="info">None of the selected students were found.</Alert>}

			{lines && lines.length > 0 && (
				<Paper component="form" onSubmit={submit} sx={{ p: 3 }}>
					<Stack spacing={3}>
						<Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
							<TextField select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} disabled={busy} required sx={{ minWidth: 200 }}>
								{Object.entries(RECORDABLE_METHOD_LABEL).map(([value, label]) => (
									<MenuItem key={value} value={value}>
										{label}
									</MenuItem>
								))}
							</TextField>
							<TextField
								label="Payment date"
								type="date"
								value={date}
								onChange={(e) => setDate(e.target.value)}
								disabled={busy}
								required
								slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
							/>
						</Box>

						<TableContainer>
							<Table size="small" aria-label="Students to collect from">
								<TableHead>
									<TableRow>
										<TableCell padding="checkbox" />
										<TableCell>Student</TableCell>
										<TableCell>Class</TableCell>
										<TableCell align="right">Outstanding</TableCell>
										<TableCell>Amount</TableCell>
										{REFERENCE_LABEL[method] && <TableCell>{REFERENCE_LABEL[method]}</TableCell>}
										{method === "CHEQUE" && <TableCell>Bank name</TableCell>}
									</TableRow>
								</TableHead>
								<TableBody>
									{lines.map((line) => {
										const { studentEnrollmentId: id, studentName } = line.student;
										const locked = busy || line.receiptNumber !== null || !line.included;
										return (
											<TableRow key={id}>
												<TableCell padding="checkbox">
													<Checkbox
														checked={line.included}
														disabled={busy || line.receiptNumber !== null || line.invoices.length === 0}
														onChange={() => update(id, { included: !line.included })}
														slotProps={{ input: { "aria-label": `Collect from ${studentName}` } }}
													/>
												</TableCell>
												<TableCell>
													{studentName}
													{line.receiptNumber && <Chip size="small" color="success" label={`Paid · ${line.receiptNumber}`} sx={{ ml: 1 }} />}
													{line.error && (
														<Typography variant="body2" color="error">
															{line.error}
														</Typography>
													)}
												</TableCell>
												<TableCell>{line.student.classLabel}</TableCell>
												<TableCell align="right">{line.receiptNumber ? "—" : currency(due(line))}</TableCell>
												<TableCell>
													<TextField
														size="small"
														type="number"
														value={line.amount}
														onChange={(e) => update(id, { amount: e.target.value })}
														disabled={locked}
														error={!locked && tooMuch(line)}
														helperText={!locked && tooMuch(line) ? `Only ${currency(due(line))} is owed` : undefined}
														slotProps={{ htmlInput: { min: 0.01, step: 0.01, "aria-label": `Amount for ${studentName}` } }}
														sx={{ width: 140 }}
													/>
												</TableCell>
												{REFERENCE_LABEL[method] && (
													<TableCell>
														<TextField
															size="small"
															value={line.reference}
															onChange={(e) => update(id, { reference: e.target.value })}
															disabled={locked}
															required={method === "CHEQUE"}
															slotProps={{ htmlInput: { "aria-label": `${REFERENCE_LABEL[method]} for ${studentName}` } }}
														/>
													</TableCell>
												)}
												{method === "CHEQUE" && (
													<TableCell>
														<TextField
															size="small"
															value={line.bankName}
															onChange={(e) => update(id, { bankName: e.target.value })}
															disabled={locked}
															required
															slotProps={{ htmlInput: { "aria-label": `Bank name for ${studentName}` } }}
														/>
													</TableCell>
												)}
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</TableContainer>

						<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
							<Typography sx={{ mr: "auto" }}>
								{paying.length} {paying.length === 1 ? "student" : "students"} · {currency(total)}
							</Typography>
							<Button onClick={goBack} disabled={busy}>
								{recorded > 0 ? "Done" : "Cancel"}
							</Button>
							<Button type="submit" variant="contained" disabled={busy || !ready}>
								{busy ? "Recording…" : "Record payments"}
							</Button>
						</Stack>
					</Stack>
				</Paper>
			)}
		</Stack>
	);
}
