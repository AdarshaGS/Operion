import { useEffect, useRef, useState, type FormEvent } from "react";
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
import Divider from "@mui/material/Divider";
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
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { Can } from "../../auth/Can";
import { useAuth } from "../../auth/AuthContext";
import { recordAdjustment } from "../../api/adjustments";
import { DialogErrorAlert } from "../../components/DialogErrorAlert";
import { ApiError } from "../../api/client";
import { uploadAsset } from "../../api/assets";
import { assignFee, listFeeAssignments, type StudentFeeAssignmentResponse } from "../../api/feeAssignments";
import { listFeeApprovers, type FeeApproverResponse } from "../../api/feeApprovers";
import { listFeeCategories, type FeeCategoryResponse } from "../../api/feeCategories";
import { listFeeStructureGroups } from "../../api/feeStructureGroups";
import { listFeeStructures, type FeeStructureResponse } from "../../api/feeStructures";
import { generateInvoice, listInvoices, type InvoiceResponse } from "../../api/invoices";
import { bouncePayment, cancelPayment, downloadReceipt, listPayments, recordPayment, type AllocationEntry, type PaymentResponse } from "../../api/payments";
import { recordRefund } from "../../api/refunds";
import { recordWaiver } from "../../api/waivers";
import { colors } from "../../theme";

const PAYMENT_METHODS = ["CASH", "CHEQUE", "UPI", "CARD", "BANK_TRANSFER"];

const PAYMENT_REFERENCE_LABEL: Record<string, string> = {
	UPI: "UTR number",
	CHEQUE: "Cheque number",
	BANK_TRANSFER: "Reference number",
	CARD: "Transaction ID",
};

const PAYMENT_FREQUENCY_LABEL: Record<string, string> = {
	MONTHLY: "Monthly",
	QUARTERLY: "Quarterly",
	HALF_YEARLY: "Half-yearly",
	ONE_SHOT: "One-shot",
};

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", SUPERSEDED: "Superseded" };
const ASSIGNMENT_STATUS_COLOR: Record<string, "success" | "default"> = { ACTIVE: "success", SUPERSEDED: "default" };

const INVOICE_STATUS_LABEL: Record<string, string> = { ISSUED: "Issued", PARTIALLY_PAID: "Partially paid", PAID: "Paid" };
const INVOICE_STATUS_COLOR: Record<string, "success" | "warning" | "default"> = {
	ISSUED: "default",
	PARTIALLY_PAID: "warning",
	PAID: "success",
};

const PAYMENT_STATUS_LABEL: Record<string, string> = { CLEARED: "Cleared", BOUNCED: "Bounced", CANCELLED: "Cancelled" };
const PAYMENT_STATUS_COLOR: Record<string, "success" | "error" | "default"> = { CLEARED: "success", BOUNCED: "error", CANCELLED: "default" };

function currency(amount: number): string {
	return `₹${amount.toLocaleString("en-IN")}`;
}

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

interface Props {
	studentEnrollmentId: number;
	academicYearId: number;
	schoolClassId: number;
	/** Opens the Assign fee dialog as soon as this class/year's fee structures have loaded (used by the student page's "Assign fee" shortcut). */
	openAssignOnLoad?: boolean;
}

export function StudentFeesPanel({ studentEnrollmentId, academicYearId, schoolClassId, openAssignOnLoad }: Props) {
	const { hasAnyPermission } = useAuth();
	const [assignments, setAssignments] = useState<StudentFeeAssignmentResponse[]>([]);
	const [invoices, setInvoices] = useState<InvoiceResponse[]>([]);
	const [payments, setPayments] = useState<PaymentResponse[]>([]);
	const [feeStructures, setFeeStructures] = useState<FeeStructureResponse[]>([]);
	const [categories, setCategories] = useState<FeeCategoryResponse[]>([]);
	const [feeApprovers, setFeeApprovers] = useState<FeeApproverResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	// Errors from an action taken inside a dialog belong inside that dialog - the page-level alert sits behind its backdrop.
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [assignDialogOpen, setAssignDialogOpen] = useState(false);
	const [feeStructureId, setFeeStructureId] = useState("");
	const [discountAmount, setDiscountAmount] = useState("");
	const [discountReason, setDiscountReason] = useState("");
	const [approvedBy, setApprovedBy] = useState("");

	const [invoiceDialogAssignment, setInvoiceDialogAssignment] = useState<StudentFeeAssignmentResponse | null>(null);
	const [installmentId, setInstallmentId] = useState("");

	const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
	const [paymentAmount, setPaymentAmount] = useState("");
	const [paymentMethod, setPaymentMethod] = useState("CASH");
	const [paymentDate, setPaymentDate] = useState(today());
	const [paymentRemarks, setPaymentRemarks] = useState("");
	const [paymentReference, setPaymentReference] = useState("");
	const [paymentBankName, setPaymentBankName] = useState("");
	const [assignFrequency, setAssignFrequency] = useState("");
	const [assignProofFileReference, setAssignProofFileReference] = useState<string | null>(null);
	const [assignProofFileName, setAssignProofFileName] = useState<string | null>(null);
	const [allocations, setAllocations] = useState<Record<number, string>>({});
	const [receiptDialogPayment, setReceiptDialogPayment] = useState<PaymentResponse | null>(null);

	const [refundDialogPayment, setRefundDialogPayment] = useState<PaymentResponse | null>(null);
	const [cancelDialogPayment, setCancelDialogPayment] = useState<PaymentResponse | null>(null);
	const [cancelReason, setCancelReason] = useState("");
	const [cancelApprovedBy, setCancelApprovedBy] = useState("");
	const [refundInvoiceId, setRefundInvoiceId] = useState("");
	const [refundAmount, setRefundAmount] = useState("");
	const [refundReason, setRefundReason] = useState("");
	const [refundApprovedBy, setRefundApprovedBy] = useState("");
	const [refundProofFileReference, setRefundProofFileReference] = useState<string | null>(null);
	const [refundProofFileName, setRefundProofFileName] = useState<string | null>(null);

	const [adjustmentDialogInvoice, setAdjustmentDialogInvoice] = useState<InvoiceResponse | null>(null);
	const [adjustmentAmount, setAdjustmentAmount] = useState("");
	const [adjustmentReason, setAdjustmentReason] = useState("");
	const [adjustmentApprovedBy, setAdjustmentApprovedBy] = useState("");
	const [adjustmentProofFileReference, setAdjustmentProofFileReference] = useState<string | null>(null);
	const [adjustmentProofFileName, setAdjustmentProofFileName] = useState<string | null>(null);

	const [waiverDialogInvoice, setWaiverDialogInvoice] = useState<InvoiceResponse | null>(null);
	const [waiverAmount, setWaiverAmount] = useState("");
	const [waiverReason, setWaiverReason] = useState("");
	const [waiverApprovedBy, setWaiverApprovedBy] = useState("");
	const [waiverProofFileReference, setWaiverProofFileReference] = useState<string | null>(null);
	const [waiverProofFileName, setWaiverProofFileName] = useState<string | null>(null);

	const [submitting, setSubmitting] = useState(false);

	function refresh() {
		listFeeAssignments(studentEnrollmentId)
			.then(setAssignments)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load fee assignments"));
		listInvoices(studentEnrollmentId)
			.then(setInvoices)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load invoices"));
		listPayments(studentEnrollmentId)
			.then(setPayments)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load payment history"));
	}

	useEffect(refresh, [studentEnrollmentId]);

	useEffect(() => {
		listFeeStructureGroups(academicYearId, schoolClassId)
			.then((groups) => (groups[0] ? listFeeStructures(groups[0].id) : []))
			.then(setFeeStructures)
			.catch(() => {});
		listFeeCategories().then(setCategories).catch(() => {});
		listFeeApprovers().then(setFeeApprovers).catch(() => {});
	}, [academicYearId, schoolClassId]);

	const autoOpenedAssign = useRef(false);
	useEffect(() => {
		if (openAssignOnLoad && !autoOpenedAssign.current && feeStructures.length > 0) {
			autoOpenedAssign.current = true;
			setAssignDialogOpen(true);
		}
	}, [openAssignOnLoad, feeStructures]);

	useEffect(() => {
		setDialogError(null);
	}, [assignDialogOpen, invoiceDialogAssignment, paymentDialogOpen, refundDialogPayment, cancelDialogPayment, adjustmentDialogInvoice, waiverDialogInvoice]);

	function structureFor(id: number): FeeStructureResponse | undefined {
		return feeStructures.find((s) => s.id === id);
	}

	function approverFor(userId: string): FeeApproverResponse | null {
		return feeApprovers.find((a) => String(a.userId) === userId) ?? null;
	}

	async function handleProofSelected(file: File | null, setReference: (v: string | null) => void, setName: (v: string | null) => void) {
		if (!file) return;
		try {
			const uploaded = await uploadAsset(file);
			setReference(uploaded.reference);
			setName(file.name);
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to upload proof");
		}
	}

	function isTransport(feeStructureId: number): boolean {
		const structure = structureFor(feeStructureId);
		return !!structure && categories.find((c) => c.id === structure.feeCategoryId)?.categoryType === "TRANSPORT";
	}

	// Transport fees are kept apart from tuition/other fees so the two can be read (and chased) separately.
	const activeAssignments = assignments.filter((a) => a.status === "ACTIVE");
	const transportTotal = activeAssignments.filter((a) => isTransport(a.feeStructureId)).reduce((sum, a) => sum + Number(a.effectiveAmount), 0);
	const generalTotal = activeAssignments.filter((a) => !isTransport(a.feeStructureId)).reduce((sum, a) => sum + Number(a.effectiveAmount), 0);

	function categoryName(feeCategoryId: number): string {
		return categories.find((c) => c.id === feeCategoryId)?.name ?? `Category #${feeCategoryId}`;
	}

	function structureLabel(structure: FeeStructureResponse): string {
		return `${categoryName(structure.feeCategoryId)} — ${structure.amount}`;
	}

	async function handleAssign(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await assignFee({
				studentEnrollmentId,
				feeStructureId: Number(feeStructureId),
				discountAmount: discountAmount ? Number(discountAmount) : null,
				discountReason: discountReason || null,
				approvedBy: approvedBy ? Number(approvedBy) : null,
				paymentFrequency: assignFrequency || null,
				proofFileReference: assignProofFileReference,
				proofFileName: assignProofFileName,
			});
			setFeeStructureId("");
			setAssignFrequency("");
			setAssignProofFileReference(null);
			setAssignProofFileName(null);
			setDiscountAmount("");
			setDiscountReason("");
			setApprovedBy("");
			setAssignDialogOpen(false);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to assign fee");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleGenerateInvoice(event: FormEvent) {
		event.preventDefault();
		if (!invoiceDialogAssignment) return;
		setSubmitting(true);
		try {
			await generateInvoice(invoiceDialogAssignment.id, Number(installmentId));
			setInvoiceDialogAssignment(null);
			setInstallmentId("");
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to generate invoice");
		} finally {
			setSubmitting(false);
		}
	}

	const outstandingInvoices = invoices.filter((invoice) => invoice.outstanding > 0);
	const totalCollected = invoices.reduce((sum, invoice) => sum + invoice.amountPaid, 0);
	const totalOutstanding = invoices.reduce((sum, invoice) => sum + invoice.outstanding, 0);
	const overdueCount = invoices.filter((invoice) => invoice.outstanding > 0 && invoice.dueDate < today()).length;

	const allocatedTotal = Object.values(allocations).reduce((sum, value) => sum + (Number(value) || 0), 0);
	const allocationsMatch = Math.abs(allocatedTotal - (Number(paymentAmount) || 0)) < 0.005;

	function openPaymentDialog() {
		setPaymentAmount("");
		setPaymentMethod("CASH");
		setPaymentDate(today());
		setPaymentRemarks("");
		setPaymentReference("");
		setPaymentBankName("");
		setAllocations({});
		setPaymentDialogOpen(true);
	}

	function toggleInvoiceAllocation(invoice: InvoiceResponse, checked: boolean) {
		setAllocations((prev) => {
			const next = { ...prev };
			if (checked) {
				next[invoice.id] = String(invoice.outstanding);
			} else {
				delete next[invoice.id];
			}
			return next;
		});
	}

	async function handleRecordPayment(event: FormEvent) {
		event.preventDefault();
		if (!allocationsMatch || Object.keys(allocations).length === 0) return;
		setSubmitting(true);
		try {
			const entries: AllocationEntry[] = Object.entries(allocations).map(([invoiceId, amount]) => ({
				invoiceId: Number(invoiceId),
				amount: Number(amount),
			}));
			const payment = await recordPayment({
				academicYearId,
				paymentReference: paymentMethod === "CASH" ? null : paymentReference || null,
				paymentBankName: paymentMethod === "CHEQUE" ? paymentBankName || null : null,
				amount: Number(paymentAmount),
				paymentMethod,
				paymentDate,
				remarks: paymentRemarks || null,
				allocations: entries,
			});
			setPaymentDialogOpen(false);
			setReceiptDialogPayment(payment);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to record payment");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleDownloadReceipt(payment: PaymentResponse) {
		try {
			await downloadReceipt(payment.id, payment.receiptNumber);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to download the receipt");
		}
	}

	async function handleBounce(payment: PaymentResponse) {
		setSubmitting(true);
		try {
			await bouncePayment(payment.id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to mark payment bounced");
		} finally {
			setSubmitting(false);
		}
	}

	function openCancelDialog(payment: PaymentResponse) {
		setCancelReason("");
		setCancelApprovedBy("");
		setCancelDialogPayment(payment);
	}

	async function handleCancelPayment(event: FormEvent) {
		event.preventDefault();
		if (!cancelDialogPayment) return;
		setSubmitting(true);
		try {
			await cancelPayment(cancelDialogPayment.id, cancelReason, Number(cancelApprovedBy));
			setCancelDialogPayment(null);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to cancel payment");
		} finally {
			setSubmitting(false);
		}
	}

	function openRefundDialog(payment: PaymentResponse) {
		setRefundInvoiceId("");
		setRefundAmount("");
		setRefundReason("");
		setRefundApprovedBy("");
		setRefundProofFileReference(null);
		setRefundProofFileName(null);
		setRefundDialogPayment(payment);
	}

	async function handleRefund(event: FormEvent) {
		event.preventDefault();
		if (!refundDialogPayment) return;
		setSubmitting(true);
		try {
			await recordRefund({
				paymentId: refundDialogPayment.id,
				invoiceId: Number(refundInvoiceId),
				amount: Number(refundAmount),
				reason: refundReason,
				approvedBy: Number(refundApprovedBy),
				refundDate: today(),
				proofFileReference: refundProofFileReference,
				proofFileName: refundProofFileName,
			});
			setRefundDialogPayment(null);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to record refund");
		} finally {
			setSubmitting(false);
		}
	}

	function openAdjustmentDialog(invoice: InvoiceResponse) {
		setAdjustmentAmount("");
		setAdjustmentReason("");
		setAdjustmentApprovedBy("");
		setAdjustmentProofFileReference(null);
		setAdjustmentProofFileName(null);
		setAdjustmentDialogInvoice(invoice);
	}

	async function handleAdjustment(event: FormEvent) {
		event.preventDefault();
		if (!adjustmentDialogInvoice) return;
		setSubmitting(true);
		try {
			await recordAdjustment({
				invoiceId: adjustmentDialogInvoice.id,
				amount: Number(adjustmentAmount),
				reason: adjustmentReason,
				approvedBy: Number(adjustmentApprovedBy),
				adjustmentDate: today(),
				proofFileReference: adjustmentProofFileReference,
				proofFileName: adjustmentProofFileName,
			});
			setAdjustmentDialogInvoice(null);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to record adjustment");
		} finally {
			setSubmitting(false);
		}
	}

	function openWaiverDialog(invoice: InvoiceResponse) {
		setWaiverAmount(String(invoice.outstanding));
		setWaiverReason("");
		setWaiverApprovedBy("");
		setWaiverProofFileReference(null);
		setWaiverProofFileName(null);
		setWaiverDialogInvoice(invoice);
	}

	async function handleWaiver(event: FormEvent) {
		event.preventDefault();
		if (!waiverDialogInvoice) return;
		setSubmitting(true);
		try {
			await recordWaiver({
				invoiceId: waiverDialogInvoice.id,
				amount: Number(waiverAmount),
				reason: waiverReason,
				approvedBy: Number(waiverApprovedBy),
				waiverDate: today(),
				proofFileReference: waiverProofFileReference,
				proofFileName: waiverProofFileName,
			});
			setWaiverDialogInvoice(null);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to record waiver");
		} finally {
			setSubmitting(false);
		}
	}

	const canAdjust = hasAnyPermission(["FEE_ADJUSTMENT_MANAGE"]);
	const canWaive = hasAnyPermission(["FEE_WAIVER_APPROVE"]);

	return (
		<Stack spacing={3}>
			{error && <Alert severity="error">{error}</Alert>}

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<Typography variant="h6">Fee assignments</Typography>
						<Can anyOf={["FEE_ASSIGNMENT_MANAGE"]}>
<Button size="small" startIcon={<AddIcon />} onClick={() => setAssignDialogOpen(true)} disabled={feeStructures.length === 0}>
							Assign fee
						</Button>
</Can>
					</Box>

					{feeStructures.length === 0 && (
						<Alert severity="info">No fee structures exist for this student's class/year yet — add one under Fee structures first.</Alert>
					)}

					{transportTotal > 0 && (
						<Stack direction="row" spacing={1}>
							<Chip size="small" variant="outlined" label={`Tuition & other: ${currency(generalTotal)}`} />
							<Chip size="small" variant="outlined" color="info" label={`Transport: ${currency(transportTotal)}`} />
						</Stack>
					)}

					{assignments.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Structure</TableCell>
										<TableCell>Frequency</TableCell>
										<TableCell>Base</TableCell>
										<TableCell>Discount</TableCell>
										<TableCell>Effective</TableCell>
										<TableCell>Status</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{assignments.map((assignment) => (
										<TableRow key={assignment.id}>
											<TableCell>
											{(() => {
												const structure = structureFor(assignment.feeStructureId);
												return structure ? categoryName(structure.feeCategoryId) : `Structure #${assignment.feeStructureId}`;
											})()}
											{isTransport(assignment.feeStructureId) && <Chip label="Transport" size="small" color="info" sx={{ ml: 1 }} />}
										</TableCell>
											<TableCell>{PAYMENT_FREQUENCY_LABEL[assignment.paymentFrequency] ?? "—"}</TableCell>
											<TableCell>{assignment.baseAmount}</TableCell>
											<TableCell>{assignment.discountAmount ?? "—"}</TableCell>
											<TableCell>{assignment.effectiveAmount}</TableCell>
											<TableCell>
												<Chip
													label={ASSIGNMENT_STATUS_LABEL[assignment.status] ?? assignment.status}
													color={ASSIGNMENT_STATUS_COLOR[assignment.status] ?? "default"}
													size="small"
												/>
											</TableCell>
											<TableCell>
												<Can anyOf={["FEE_INVOICE_MANAGE"]}>
<Button size="small" onClick={() => setInvoiceDialogAssignment(assignment)}>
													Generate invoice
												</Button>
</Can>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<Typography variant="h6">Invoices</Typography>
						<Can anyOf={["FEE_COLLECT"]}>
<Button size="small" startIcon={<AddIcon />} onClick={openPaymentDialog} disabled={outstandingInvoices.length === 0}>
							Record payment
						</Button>
</Can>
					</Box>

					{invoices.length === 0 && <Alert severity="info">No invoices generated yet.</Alert>}

					{invoices.length > 0 && (
						<Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1.5 }}>
							<Box sx={{ border: `1px solid ${colors.rule}`, borderRadius: 1, p: 1.5, bgcolor: colors.paperRaised }}>
								<Typography variant="overline" sx={{ color: colors.inkFaint, fontSize: "0.65rem" }}>
									Collected
								</Typography>
								<Typography variant="h6" sx={{ color: colors.ok }}>
									{currency(totalCollected)}
								</Typography>
							</Box>
							<Box sx={{ border: `1px solid ${colors.rule}`, borderRadius: 1, p: 1.5, bgcolor: colors.paperRaised }}>
								<Typography variant="overline" sx={{ color: colors.inkFaint, fontSize: "0.65rem" }}>
									Outstanding
								</Typography>
								<Typography variant="h6" sx={{ color: colors.warn }}>
									{currency(totalOutstanding)}
								</Typography>
							</Box>
							<Box sx={{ border: `1px solid ${colors.rule}`, borderRadius: 1, p: 1.5, bgcolor: colors.paperRaised }}>
								<Typography variant="overline" sx={{ color: colors.inkFaint, fontSize: "0.65rem" }}>
									Overdue
								</Typography>
								<Typography variant="h6" sx={{ color: overdueCount > 0 ? colors.bad : "inherit" }}>
									{overdueCount} invoice{overdueCount === 1 ? "" : "s"}
								</Typography>
							</Box>
						</Box>
					)}

					{invoices.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Invoice #</TableCell>
										<TableCell>Due date</TableCell>
										<TableCell>Total</TableCell>
										<TableCell>Paid</TableCell>
										<TableCell>Outstanding</TableCell>
										<TableCell>Status</TableCell>
										{(canAdjust || canWaive) && <TableCell />}
									</TableRow>
								</TableHead>
								<TableBody>
									{invoices.map((invoice) => (
										<TableRow key={invoice.id}>
											<TableCell>{invoice.invoiceNumber}</TableCell>
											<TableCell>{invoice.dueDate}</TableCell>
											<TableCell>{currency(invoice.totalAmount)}</TableCell>
											<TableCell>{currency(invoice.amountPaid)}</TableCell>
											<TableCell>{currency(invoice.outstanding)}</TableCell>
											<TableCell>
												<Chip
													label={INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status}
													color={INVOICE_STATUS_COLOR[invoice.status] ?? "default"}
													size="small"
												/>
											</TableCell>
											{(canAdjust || canWaive) && (
												<TableCell>
													<Stack direction="row" spacing={1}>
														<Can anyOf={["FEE_ADJUSTMENT_MANAGE"]}>
															<Button size="small" onClick={() => openAdjustmentDialog(invoice)}>
																Adjust
															</Button>
														</Can>
														<Can anyOf={["FEE_WAIVER_APPROVE"]}>
															<Button size="small" onClick={() => openWaiverDialog(invoice)} disabled={invoice.outstanding <= 0}>
																Waive
															</Button>
														</Can>
													</Stack>
												</TableCell>
											)}
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Typography variant="h6">Payment history</Typography>

					{payments.length === 0 && <Alert severity="info">No payments recorded yet.</Alert>}

					{payments.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Receipt #</TableCell>
										<TableCell>Date</TableCell>
										<TableCell>Method</TableCell>
										<TableCell>Reference</TableCell>
										<TableCell>Amount</TableCell>
										<TableCell>Status</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{payments.map((payment) => (
										<TableRow key={payment.id}>
											<TableCell>{payment.receiptNumber}</TableCell>
											<TableCell>{payment.paymentDate}</TableCell>
											<TableCell>{payment.paymentMethod}</TableCell>
											<TableCell>{payment.paymentReference ? (payment.paymentBankName ? `${payment.paymentReference} · ${payment.paymentBankName}` : payment.paymentReference) : "—"}</TableCell>
											<TableCell>{currency(payment.amount)}</TableCell>
											<TableCell>
												<Chip
													label={PAYMENT_STATUS_LABEL[payment.status] ?? payment.status}
													color={PAYMENT_STATUS_COLOR[payment.status] ?? "default"}
													size="small"
												/>
											</TableCell>
											<TableCell>
												<Stack direction="row" spacing={1}>
														<Button size="small" onClick={() => handleDownloadReceipt(payment)}>
															Receipt
														</Button>
														<Can anyOf={["FEE_REFUND_APPROVE"]}>
															<Button size="small" onClick={() => openRefundDialog(payment)} disabled={payment.status !== "CLEARED"}>
																Refund
															</Button>
														</Can>
														{(payment.paymentMethod === "CHEQUE" || payment.paymentMethod === "BANK_TRANSFER") && (
															<Can anyOf={["FEE_COLLECT"]}>
																<Button size="small" color="error" onClick={() => handleBounce(payment)} disabled={payment.status !== "CLEARED"}>
																	Mark bounced
																</Button>
															</Can>
														)}
														<Can anyOf={["FEE_PAYMENT_CANCEL"]}>
															<Button size="small" color="error" onClick={() => openCancelDialog(payment)} disabled={payment.status !== "CLEARED"}>
																Cancel payment
															</Button>
														</Can>
												</Stack>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>

			<Dialog open={assignDialogOpen} onClose={() => setAssignDialogOpen(false)} component="form" onSubmit={handleAssign} fullWidth maxWidth="xs">
				<DialogTitle>Assign fee</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Fee structure" value={feeStructureId} onChange={(e) => setFeeStructureId(e.target.value)} required fullWidth>
							{feeStructures.map((structure) => (
								<MenuItem key={structure.id} value={structure.id}>
									{structureLabel(structure)}
								</MenuItem>
							))}
						</TextField>
						{feeStructureId && (
							<TextField
								select
								label="Payment frequency"
								value={assignFrequency || structureFor(Number(feeStructureId))?.paymentFrequency || ""}
								onChange={(e) => setAssignFrequency(e.target.value)}
								fullWidth
							>
								{Object.entries(PAYMENT_FREQUENCY_LABEL).map(([value, label]) => (
									<MenuItem key={value} value={value}>
										{label}
									</MenuItem>
								))}
							</TextField>
						)}
						<Divider />
						<Typography variant="caption" color="text.secondary">
							Optional discount — requires both a reason and an approver
						</Typography>
						{feeStructureId && structureFor(Number(feeStructureId))?.oneShotDiscountAmount && (
							<Button
								size="small"
								variant="outlined"
								sx={{ alignSelf: "flex-start" }}
								onClick={() => {
									const structure = structureFor(Number(feeStructureId));
									if (!structure?.oneShotDiscountAmount) return;
									setDiscountAmount(String(structure.oneShotDiscountAmount));
									setDiscountReason("One-shot payment discount");
									setAssignFrequency("ONE_SHOT");
								}}
							>
								Use one-shot discount ({structureFor(Number(feeStructureId))?.oneShotDiscountAmount})
							</Button>
						)}
						<TextField label="Discount amount" type="number" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} fullWidth />
						<TextField label="Discount reason" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} fullWidth />
						<Autocomplete
							options={feeApprovers}
							getOptionLabel={(option) => option.name}
							value={approverFor(approvedBy)}
							onChange={(_, value) => setApprovedBy(value ? String(value.userId) : "")}
							renderInput={(params) => <TextField {...params} label="Approved by" />}
						/>
						<Button component="label" variant="outlined" size="small">
							{assignProofFileName ?? "Attach approval proof (optional)"}
							<input
								type="file"
								hidden
								onChange={(e) => handleProofSelected(e.target.files?.[0] ?? null, setAssignProofFileReference, setAssignProofFileName)}
							/>
						</Button>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAssignDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !feeStructureId}>
						Assign
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={invoiceDialogAssignment !== null} onClose={() => setInvoiceDialogAssignment(null)} component="form" onSubmit={handleGenerateInvoice} fullWidth maxWidth="xs">
				<DialogTitle>Generate invoice</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<TextField
						select
						label="Installment"
						value={installmentId}
						onChange={(e) => setInstallmentId(e.target.value)}
						required
						fullWidth
						sx={{ mt: 1 }}
					>
						{(invoiceDialogAssignment ? structureFor(invoiceDialogAssignment.feeStructureId)?.installments ?? [] : []).map((installment) => (
							<MenuItem key={installment.id} value={installment.id}>
								#{installment.installmentNumber} — due {installment.dueDate} — {installment.amount}
							</MenuItem>
						))}
					</TextField>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setInvoiceDialogAssignment(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !installmentId}>
						Generate
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={paymentDialogOpen} onClose={() => setPaymentDialogOpen(false)} component="form" onSubmit={handleRecordPayment} fullWidth maxWidth="sm">
				<DialogTitle>Record payment</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Box sx={{ display: "flex", gap: 2 }}>
							<TextField label="Amount" type="number" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} required fullWidth />
							<TextField select label="Method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} required fullWidth>
								{PAYMENT_METHODS.map((method) => (
									<MenuItem key={method} value={method}>
										{method}
									</MenuItem>
								))}
							</TextField>
						</Box>
						{PAYMENT_REFERENCE_LABEL[paymentMethod] && (
							<TextField
								label={PAYMENT_REFERENCE_LABEL[paymentMethod]}
								value={paymentReference}
								onChange={(e) => setPaymentReference(e.target.value)}
								fullWidth
							/>
						)}
						{paymentMethod === "CHEQUE" && (
							<TextField label="Bank name" value={paymentBankName} onChange={(e) => setPaymentBankName(e.target.value)} fullWidth />
						)}
						<TextField
							label="Payment date"
							type="date"
							value={paymentDate}
							onChange={(e) => setPaymentDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField label="Remarks" value={paymentRemarks} onChange={(e) => setPaymentRemarks(e.target.value)} fullWidth />

						<Divider />
						<Typography variant="subtitle2">Allocate to outstanding invoices</Typography>
						{outstandingInvoices.map((invoice) => (
							<Box key={invoice.id} sx={{ display: "flex", gap: 2, alignItems: "center" }}>
								<Checkbox
									checked={invoice.id in allocations}
									onChange={(e) => toggleInvoiceAllocation(invoice, e.target.checked)}
								/>
								<Typography sx={{ flex: 1 }}>
									{invoice.invoiceNumber} (outstanding {invoice.outstanding})
								</Typography>
								<TextField
									label="Allocate"
									type="number"
									size="small"
									value={allocations[invoice.id] ?? ""}
									disabled={!(invoice.id in allocations)}
									onChange={(e) => setAllocations((prev) => ({ ...prev, [invoice.id]: e.target.value }))}
									sx={{ width: 140 }}
								/>
							</Box>
						))}

						{!allocationsMatch && (
							<Alert severity="warning">
								Allocated {allocatedTotal}, must equal the payment amount ({paymentAmount || 0}).
							</Alert>
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setPaymentDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !allocationsMatch || Object.keys(allocations).length === 0}>
						Record
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={receiptDialogPayment !== null} onClose={() => setReceiptDialogPayment(null)} fullWidth maxWidth="xs">
				<DialogTitle>Payment recorded</DialogTitle>
				<DialogContent>
					<Stack spacing={1.5} sx={{ mt: 1 }}>
						<Typography variant="body2" color="text.secondary">
							Receipt number
						</Typography>
						<Typography variant="h5" sx={{ fontFamily: "monospace" }}>
							{receiptDialogPayment?.receiptNumber}
						</Typography>
						<Typography variant="body2" color="text.secondary">
							{receiptDialogPayment && currency(receiptDialogPayment.amount)} via {receiptDialogPayment?.paymentMethod}
						</Typography>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => receiptDialogPayment && handleDownloadReceipt(receiptDialogPayment)}>Download receipt</Button>
					<Button variant="contained" onClick={() => setReceiptDialogPayment(null)}>
						Done
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={refundDialogPayment !== null} onClose={() => setRefundDialogPayment(null)} component="form" onSubmit={handleRefund} fullWidth maxWidth="xs">
				<DialogTitle>Refund payment {refundDialogPayment?.receiptNumber}</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Invoice" value={refundInvoiceId} onChange={(e) => setRefundInvoiceId(e.target.value)} required fullWidth>
							{invoices.map((invoice) => (
								<MenuItem key={invoice.id} value={invoice.id}>
									{invoice.invoiceNumber} (paid {invoice.amountPaid})
								</MenuItem>
							))}
						</TextField>
						<TextField label="Amount" type="number" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required fullWidth />
						<TextField label="Reason" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} required fullWidth />
						<Autocomplete
							options={feeApprovers}
							getOptionLabel={(option) => option.name}
							value={approverFor(refundApprovedBy)}
							onChange={(_, value) => setRefundApprovedBy(value ? String(value.userId) : "")}
							renderInput={(params) => <TextField {...params} label="Approved by" required />}
						/>
						<Button component="label" variant="outlined" size="small">
							{refundProofFileName ?? "Attach proof (optional)"}
							<input
								type="file"
								hidden
								onChange={(e) => handleProofSelected(e.target.files?.[0] ?? null, setRefundProofFileReference, setRefundProofFileName)}
							/>
						</Button>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setRefundDialogPayment(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !refundInvoiceId || !refundAmount || !refundReason || !refundApprovedBy}>
						Refund
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={cancelDialogPayment !== null} onClose={() => setCancelDialogPayment(null)} component="form" onSubmit={handleCancelPayment} fullWidth maxWidth="xs">
				<DialogTitle>Cancel payment {cancelDialogPayment?.receiptNumber}</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Alert severity="warning">
							This reverses the payment in the books and marks the receipt cancelled. It does not return any money
							{cancelDialogPayment?.paymentMethod === "ONLINE" ? " - an online (gateway) payment must be refunded through the gateway separately" : ""}. The receipt number is not reused.
						</Alert>
						<TextField label="Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required fullWidth slotProps={{ htmlInput: { maxLength: 500 } }} />
						<Autocomplete
							options={feeApprovers}
							getOptionLabel={(a) => a.name}
							value={approverFor(cancelApprovedBy)}
							onChange={(_, value) => setCancelApprovedBy(value ? String(value.userId) : "")}
							renderInput={(params) => <TextField {...params} label="Approved by" required />}
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setCancelDialogPayment(null)}>Back</Button>
					<Button type="submit" variant="contained" color="error" disabled={submitting || !cancelReason.trim() || !cancelApprovedBy}>
						Cancel payment
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={adjustmentDialogInvoice !== null} onClose={() => setAdjustmentDialogInvoice(null)} component="form" onSubmit={handleAdjustment} fullWidth maxWidth="xs">
				<DialogTitle>Adjust invoice {adjustmentDialogInvoice?.invoiceNumber}</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Typography variant="caption" color="text.secondary">
							Positive increases what's owed, negative decreases it (e.g. a billing error).
						</Typography>
						<TextField label="Amount" type="number" value={adjustmentAmount} onChange={(e) => setAdjustmentAmount(e.target.value)} required fullWidth />
						<TextField label="Reason" value={adjustmentReason} onChange={(e) => setAdjustmentReason(e.target.value)} required fullWidth />
						<Autocomplete
							options={feeApprovers}
							getOptionLabel={(option) => option.name}
							value={approverFor(adjustmentApprovedBy)}
							onChange={(_, value) => setAdjustmentApprovedBy(value ? String(value.userId) : "")}
							renderInput={(params) => <TextField {...params} label="Approved by" required />}
						/>
						<Button component="label" variant="outlined" size="small">
							{adjustmentProofFileName ?? "Attach proof (optional)"}
							<input
								type="file"
								hidden
								onChange={(e) =>
									handleProofSelected(e.target.files?.[0] ?? null, setAdjustmentProofFileReference, setAdjustmentProofFileName)
								}
							/>
						</Button>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAdjustmentDialogInvoice(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !adjustmentAmount || !adjustmentReason || !adjustmentApprovedBy}>
						Apply
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={waiverDialogInvoice !== null} onClose={() => setWaiverDialogInvoice(null)} component="form" onSubmit={handleWaiver} fullWidth maxWidth="xs">
				<DialogTitle>Waive invoice {waiverDialogInvoice?.invoiceNumber}</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Typography variant="caption" color="text.secondary">
							Forgives up to the outstanding balance ({waiverDialogInvoice && currency(waiverDialogInvoice.outstanding)}).
						</Typography>
						<TextField label="Amount" type="number" value={waiverAmount} onChange={(e) => setWaiverAmount(e.target.value)} required fullWidth />
						<TextField label="Reason" value={waiverReason} onChange={(e) => setWaiverReason(e.target.value)} required fullWidth />
						<Autocomplete
							options={feeApprovers}
							getOptionLabel={(option) => option.name}
							value={approverFor(waiverApprovedBy)}
							onChange={(_, value) => setWaiverApprovedBy(value ? String(value.userId) : "")}
							renderInput={(params) => <TextField {...params} label="Approved by" required />}
						/>
						<Button component="label" variant="outlined" size="small">
							{waiverProofFileName ?? "Attach proof (optional)"}
							<input
								type="file"
								hidden
								onChange={(e) => handleProofSelected(e.target.files?.[0] ?? null, setWaiverProofFileReference, setWaiverProofFileName)}
							/>
						</Button>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setWaiverDialogInvoice(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !waiverAmount || !waiverReason || !waiverApprovedBy}>
						Waive
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
