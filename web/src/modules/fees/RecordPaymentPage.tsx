import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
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
import { listInvoices, type InvoiceResponse } from "../../api/invoices";
import { recordPayment } from "../../api/payments";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { todayIso } from "../../layout/selectedDate";
import { allocatePayment, outstandingTotal } from "./allocatePayment";
import { collectFeeLink, targetFromParams, type CollectFeeState } from "./collectFeeLink";
import { currency } from "./money";
import { RECORDABLE_METHOD_LABEL, REFERENCE_LABEL } from "./paymentMethodLabel";
import { useFeeStudentLabel } from "./useFeeStudentLabel";

/** Takes one payment from a student. Every unpaid invoice starts ticked and the amount starts at what they owe in
 * total; a smaller amount pays the earliest-due invoices first. Once recorded it returns to the student's fees,
 * where the receipt is in the payment history. */
export function RecordPaymentPage() {
	const navigate = useNavigate();
	const state = useLocation().state as CollectFeeState | null;
	const [params] = useSearchParams();
	const target = targetFromParams(params);
	const enrollmentId = target?.studentEnrollmentId;
	const studentLabel = useFeeStudentLabel(target, state?.studentLabel);
	const canCollect = useCan("FEE_COLLECT");
	const successStamp = useSuccessStamp();

	const [invoices, setInvoices] = useState<InvoiceResponse[] | null>(null);
	const [selected, setSelected] = useState<Set<number>>(new Set());
	const [amount, setAmount] = useState("");
	const [method, setMethod] = useState("CASH");
	const [reference, setReference] = useState("");
	const [bankName, setBankName] = useState("");
	const [date, setDate] = useState(todayIso);
	const [remarks, setRemarks] = useState("");
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (enrollmentId === undefined || !canCollect) return;
		let cancelled = false;
		listInvoices(enrollmentId)
			.then((all) => {
				if (cancelled) return;
				const unpaid = all.filter((i) => i.outstanding > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
				setInvoices(unpaid);
				setSelected(new Set(unpaid.map((i) => i.id)));
				setAmount(unpaid.length > 0 ? String(outstandingTotal(unpaid)) : "");
			})
			.catch((err) => {
				if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load invoices");
			});
		return () => {
			cancelled = true;
		};
	}, [enrollmentId, canCollect]);

	if (!target) return <Navigate to="/fees" replace />;

	const goBack = () => navigate(...collectFeeLink(target, state ?? {}));
	const chosen = (invoices ?? []).filter((i) => selected.has(i.id));
	const due = outstandingTotal(chosen);
	const amountNumber = Number(amount) || 0;
	const tooMuch = amountNumber > due;
	const allocations = tooMuch ? [] : allocatePayment(amountNumber, chosen);
	const chequeIncomplete = method === "CHEQUE" && (!reference.trim() || !bankName.trim());
	const ready = allocations.length > 0 && date !== "" && !chequeIncomplete;

	function toggle(invoice: InvoiceResponse) {
		const next = new Set(selected);
		if (!next.delete(invoice.id)) next.add(invoice.id);
		setSelected(next);
		const total = outstandingTotal((invoices ?? []).filter((i) => next.has(i.id)));
		setAmount(total > 0 ? String(total) : "");
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!ready || !target || submitting.current) return;
		submitting.current = true;
		setBusy(true);
		setError(null);
		try {
			const payment = await recordPayment({
				academicYearId: target.academicYearId,
				amount: amountNumber,
				paymentMethod: method,
				paymentDate: date,
				remarks: remarks.trim() || null,
				allocations,
				paymentReference: method === "CASH" ? null : reference.trim() || null,
				paymentBankName: method === "CHEQUE" ? bankName.trim() : null,
			});
			successStamp.show(`${currency(payment.amount)} received`);
			// Replaces this page, so the browser's Back can't return to a form that was already submitted.
			const [path, options] = collectFeeLink(target, state ?? {});
			navigate(path, { ...options, replace: true });
			// The form may have been scrolled down; the student's fees should open at the top.
			window.scrollTo(0, 0);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to record payment");
		} finally {
			submitting.current = false;
			setBusy(false);
		}
	}

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Tooltip title="Back">
					<IconButton onClick={goBack} aria-label="Back" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Box sx={{ minWidth: 0 }}>
					<Typography variant="h6" component="h1">
						Record payment
					</Typography>
					{studentLabel && <Typography color="text.secondary">{studentLabel}</Typography>}
				</Box>
			</Box>

			{error && <Alert severity="error">{error}</Alert>}
			{!canCollect && <Alert severity="info">You don't have permission to record payments.</Alert>}

			{canCollect && invoices?.length === 0 && <Alert severity="success">Nothing to pay: every invoice is settled.</Alert>}

			{canCollect && invoices && invoices.length > 0 && (
				<Paper component="form" onSubmit={submit} sx={{ p: 3 }}>
					<Stack spacing={3}>
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell padding="checkbox" />
										<TableCell>Fee</TableCell>
										<TableCell>Invoice #</TableCell>
										<TableCell>Due date</TableCell>
										<TableCell align="right">Outstanding</TableCell>
										<TableCell align="right">Paying now</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{invoices.map((invoice) => (
										<TableRow key={invoice.id}>
											<TableCell padding="checkbox">
												<Checkbox
													checked={selected.has(invoice.id)}
													onChange={() => toggle(invoice)}
													slotProps={{ input: { "aria-label": `Pay ${invoice.feeCategoryName}, ${invoice.invoiceNumber}` } }}
												/>
											</TableCell>
											<TableCell>{invoice.feeCategoryName}</TableCell>
											<TableCell>{invoice.invoiceNumber}</TableCell>
											<TableCell>{invoice.dueDate}</TableCell>
											<TableCell align="right">{currency(invoice.outstanding)}</TableCell>
											<TableCell align="right">{currency(allocations.find((a) => a.invoiceId === invoice.id)?.amount ?? 0)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>

						<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
							<TextField
								label="Amount"
								type="number"
								value={amount}
								onChange={(e) => setAmount(e.target.value)}
								required
								error={tooMuch}
								helperText={tooMuch ? `The selected invoices only need ${currency(due)}` : "A smaller amount pays the earliest due first"}
								slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
							/>
							<TextField select label="Method" value={method} onChange={(e) => setMethod(e.target.value)} required>
								{Object.entries(RECORDABLE_METHOD_LABEL).map(([value, label]) => (
									<MenuItem key={value} value={value}>
										{label}
									</MenuItem>
								))}
							</TextField>
							{REFERENCE_LABEL[method] && (
								<TextField
									label={REFERENCE_LABEL[method]}
									value={reference}
									onChange={(e) => setReference(e.target.value)}
									required={method === "CHEQUE"}
								/>
							)}
							{method === "CHEQUE" && <TextField label="Bank name" value={bankName} onChange={(e) => setBankName(e.target.value)} required />}
							<TextField
								label="Payment date"
								type="date"
								value={date}
								onChange={(e) => setDate(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
							/>
							<TextField label="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
						</Box>

						<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
							<Button onClick={goBack} disabled={busy}>
								Cancel
							</Button>
							<Button type="submit" variant="contained" disabled={busy || !ready}>
								Record payment
							</Button>
						</Stack>
					</Stack>
				</Paper>
			)}
		</Stack>
	);
}
