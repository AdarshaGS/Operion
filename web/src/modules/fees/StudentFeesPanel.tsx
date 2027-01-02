import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import IconButton from "@mui/material/IconButton";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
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
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Can } from "../../auth/Can";
import { useAuth } from "../../auth/AuthContext";
import { todayIso as today } from "../../layout/selectedDate";
import { paymentMethodLabel } from "./paymentMethodLabel";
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
import { bouncePayment, cancelPayment, downloadReceipt, listPayments, type PaymentResponse } from "../../api/payments";
import { listRefunds, recordRefund, type RefundResponse } from "../../api/refunds";
import { recordWaiver } from "../../api/waivers";
import { colors } from "../../theme";

const PAYMENT_FREQUENCY_LABEL: Record<string, string> = {
	MONTHLY: "Monthly",
	QUARTERLY: "Quarterly",
	HALF_YEARLY: "Half-yearly",
	ONE_SHOT: "One-shot",
};

const ASSIGNMENT_STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", SUPERSEDED: "Superseded", ENDED: "Ended" };
const ASSIGNMENT_STATUS_COLOR: Record<string, "success" | "default"> = { ACTIVE: "success", SUPERSEDED: "default", ENDED: "default" };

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

type PaymentAction = "refund" | "bounce" | "cancel";

interface Props {
	studentEnrollmentId: number;
	academicYearId: number;
	schoolClassId: number;
	/** Opens the Assign fee dialog as soon as this class/year's fee structures have loaded (used by the student page's "Assign fee" shortcut). */
	openAssignOnLoad?: boolean;
	onRecordPayment: () => void;
}

export function StudentFeesPanel({ studentEnrollmentId, academicYearId, schoolClassId, openAssignOnLoad, onRecordPayment }: Props) {
	const { hasAnyPermission } = useAuth();
	const [assignments, setAssignments] = useState<StudentFeeAssignmentResponse[]>([]);
	const [invoices, setInvoices] = useState<InvoiceResponse[]>([]);
	const [payments, setPayments] = useState<PaymentResponse[]>([]);
	const [refunds, setRefunds] = useState<RefundResponse[]>([]);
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

	const [assignFrequency, setAssignFrequency] = useState("");
	const [assignProofFileReference, setAssignProofFileReference] = useState<string | null>(null);
	const [assignProofFileName, setAssignProofFileName] = useState<string | null>(null);

	const [invoiceMenu, setInvoiceMenu] = useState<{ anchor: HTMLElement; invoice: InvoiceResponse } | null>(null);
	const [paymentMenuAnchor, setPaymentMenuAnchor] = useState<HTMLElement | null>(null);
	// The correction being made, and the payment picked for it inside its dialog.
	const [paymentAction, setPaymentAction] = useState<PaymentAction | null>(null);
	const [actionPaymentId, setActionPaymentId] = useState("");
	const [cancelReason, setCancelReason] = useState("");
	const [cancelApprovedBy, setCancelApprovedBy] = useState("");
	const [refundInvoiceId, setRefundInvoiceId] = useState("");
	const [refundAmount, setRefundAmount] = useState("");
	const [refundReason, setRefundReason] = useState("");
	const [refundStillOwed, setRefundStillOwed] = useState<"yes" | "no" | "">("");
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
		listRefunds(studentEnrollmentId)
			.then(setRefunds)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load refunds"));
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
	}, [assignDialogOpen, invoiceDialogAssignment, paymentAction, adjustmentDialogInvoice, waiverDialogInvoice]);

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

	function categoryTypeOf(feeStructureId: number): string | undefined {
		const structure = structureFor(feeStructureId);
		return structure ? categories.find((c) => c.id === structure.feeCategoryId)?.categoryType : undefined;
	}
	function isTransport(feeStructureId: number): boolean {
		return categoryTypeOf(feeStructureId) === "TRANSPORT";
	}
	function isHostel(feeStructureId: number): boolean {
		return categoryTypeOf(feeStructureId) === "HOSTEL";
	}

	// Transport fees are kept apart from tuition/other fees so the two can be read (and chased) separately.
	const activeAssignments = assignments.filter((a) => a.status === "ACTIVE");
	const transportTotal = activeAssignments.filter((a) => isTransport(a.feeStructureId)).reduce((sum, a) => sum + Number(a.effectiveAmount), 0);
	const hostelTotal = activeAssignments.filter((a) => isHostel(a.feeStructureId)).reduce((sum, a) => sum + Number(a.effectiveAmount), 0);
	const generalTotal = activeAssignments.filter((a) => !isTransport(a.feeStructureId) && !isHostel(a.feeStructureId)).reduce((sum, a) => sum + Number(a.effectiveAmount), 0);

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

	async function handleDownloadReceipt(payment: PaymentResponse) {
		try {
			await downloadReceipt(payment.id, payment.receiptNumber);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to download the receipt");
		}
	}

	const canRefund = hasAnyPermission(["FEE_REFUND_APPROVE"]);
	const canCancelPayment = hasAnyPermission(["FEE_PAYMENT_CANCEL"]);
	const canCollect = hasAnyPermission(["FEE_COLLECT"]);

	const canCorrectPayments = canRefund || canCancelPayment || canCollect;

	const refundsOf = (payment: PaymentResponse) => refunds.filter((r) => r.paymentId === payment.id);
	const refundedAmount = (payment: PaymentResponse) => refundsOf(payment).reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100;

	// Only a cleared payment with money left on it can be corrected, and only a cheque or bank transfer can bounce.
	const clearedPayments = payments.filter((p) => p.status === "CLEARED" && refundedAmount(p) < p.amount);
	const bounceablePayments = clearedPayments.filter((p) => p.paymentMethod === "CHEQUE" || p.paymentMethod === "BANK_TRANSFER");
	const actionPayment = clearedPayments.find((p) => String(p.id) === actionPaymentId);

	function paymentStatus(payment: PaymentResponse): { label: string; color: "success" | "error" | "warning" | "default" } {
		const refunded = refundedAmount(payment);
		if (payment.status === "CLEARED" && refunded > 0) {
			return refunded >= payment.amount ? { label: "Refunded", color: "default" } : { label: "Partly refunded", color: "warning" };
		}
		return { label: PAYMENT_STATUS_LABEL[payment.status] ?? payment.status, color: PAYMENT_STATUS_COLOR[payment.status] ?? "default" };
	}

	function openPaymentAction(action: PaymentAction) {
		setPaymentMenuAnchor(null);
		setActionPaymentId("");
		setCancelReason("");
		setCancelApprovedBy("");
		setRefundInvoiceId("");
		setRefundAmount("");
		setRefundReason("");
		setRefundApprovedBy("");
		setRefundStillOwed("");
		setRefundProofFileReference(null);
		setRefundProofFileName(null);
		setPaymentAction(action);
	}

	async function submitPaymentAction(event: FormEvent, action: (payment: PaymentResponse) => Promise<unknown>, failure: string) {
		event.preventDefault();
		if (!actionPayment) return;
		setSubmitting(true);
		setDialogError(null);
		try {
			await action(actionPayment);
			setPaymentAction(null);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : failure);
		} finally {
			setSubmitting(false);
		}
	}

	const handleBounce = (event: FormEvent) => submitPaymentAction(event, (payment) => bouncePayment(payment.id), "Failed to mark payment bounced");

	const handleCancelPayment = (event: FormEvent) =>
		submitPaymentAction(event, (payment) => cancelPayment(payment.id, cancelReason, Number(cancelApprovedBy)), "Failed to cancel payment");

	const handleRefund = (event: FormEvent) =>
		submitPaymentAction(
			event,
			(payment) =>
				recordRefund({
					paymentId: payment.id,
					invoiceId: Number(refundInvoiceId),
					amount: Number(refundAmount),
					reason: refundReason,
					approvedBy: Number(refundApprovedBy),
					refundDate: today(),
					stillOwed: refundStillOwed === "yes",
					proofFileReference: refundProofFileReference,
					proofFileName: refundProofFileName,
				}),
			"Failed to record refund",
		);

	function paymentSelect(options: PaymentResponse[]) {
		return (
			<TextField select label="Payment" value={actionPaymentId} onChange={(e) => setActionPaymentId(e.target.value)} required fullWidth>
				{options.map((payment) => (
					<MenuItem key={payment.id} value={String(payment.id)}>
						{payment.receiptNumber} · {payment.paymentDate} · {paymentMethodLabel(payment.paymentMethod)} · {currency(payment.amount)}
					</MenuItem>
				))}
			</TextField>
		);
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
						<Typography variant="h6">Invoices</Typography>
						<Can anyOf={["FEE_COLLECT"]}>
<Button size="small" startIcon={<AddIcon />} onClick={onRecordPayment} disabled={outstandingInvoices.length === 0}>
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
										<TableCell>Fee</TableCell>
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
											<TableCell>{invoice.feeCategoryName}</TableCell>
											<TableCell>{invoice.invoiceNumber}</TableCell>
											<TableCell>{invoice.dueDate}</TableCell>
											<TableCell>{currency(invoice.totalAmount)}</TableCell>
											<TableCell>{currency(invoice.amountPaid)}</TableCell>
											<TableCell>{currency(invoice.outstanding)}</TableCell>
											<TableCell>
												<Chip
													// Fully refunded or waived: "Paid" would be wrong, as no money is held for it.
													label={invoice.totalAmount <= 0 ? "Nothing due" : (INVOICE_STATUS_LABEL[invoice.status] ?? invoice.status)}
													color={invoice.totalAmount <= 0 ? "default" : (INVOICE_STATUS_COLOR[invoice.status] ?? "default")}
													size="small"
												/>
											</TableCell>
											{(canAdjust || canWaive) && (
												<TableCell align="right" padding="checkbox">
													<IconButton
														size="small"
														aria-label={`Actions for ${invoice.invoiceNumber}`}
														aria-haspopup="menu"
														onClick={(e) => setInvoiceMenu({ anchor: e.currentTarget, invoice })}
													>
														<MoreVertIcon fontSize="small" />
													</IconButton>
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

					{(transportTotal > 0 || hostelTotal > 0) && (
						<Stack direction="row" spacing={1}>
							<Chip size="small" variant="outlined" label={`Tuition & other: ${currency(generalTotal)}`} />
							<Chip size="small" variant="outlined" color="info" label={`Transport: ${currency(transportTotal)}`} />
							{hostelTotal > 0 && <Chip size="small" variant="outlined" color="info" label={`Hostel: ${currency(hostelTotal)}`} />}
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
											{isHostel(assignment.feeStructureId) && <Chip label="Hostel" size="small" color="info" sx={{ ml: 1 }} />}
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
												{assignment.status === "ACTIVE" && (
													<Can anyOf={["FEE_INVOICE_MANAGE"]}>
														<Button size="small" onClick={() => setInvoiceDialogAssignment(assignment)}>
														Generate invoice
													</Button>
														</Can>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>

			{payments.length > 0 && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Payment history</Typography>
							{canCorrectPayments && (
								<IconButton aria-label="Payment actions" aria-haspopup="menu" onClick={(e) => setPaymentMenuAnchor(e.currentTarget)}>
									<MoreVertIcon />
								</IconButton>
							)}
						</Box>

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
										<Fragment key={payment.id}>
										<TableRow>
											<TableCell>{payment.receiptNumber}</TableCell>
											<TableCell>{payment.paymentDate}</TableCell>
											<TableCell>{paymentMethodLabel(payment.paymentMethod)}</TableCell>
											<TableCell>{payment.paymentReference ? (payment.paymentBankName ? `${payment.paymentReference} · ${payment.paymentBankName}` : payment.paymentReference) : "—"}</TableCell>
											<TableCell>{currency(payment.amount)}</TableCell>
											<TableCell>
												<Chip
													label={paymentStatus(payment).label}
													color={paymentStatus(payment).color}
													size="small"
												/>
											</TableCell>
											<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
												<Button size="small" onClick={() => handleDownloadReceipt(payment)}>
													Receipt
												</Button>
											</TableCell>
										</TableRow>
										{refundsOf(payment).map((refund) => (
											<TableRow key={`refund-${refund.id}`}>
												<TableCell sx={{ pl: 4, color: "text.secondary" }}>↳ Refund</TableCell>
												<TableCell>{refund.refundDate}</TableCell>
												<TableCell colSpan={2} sx={{ color: "text.secondary" }}>{refund.reason}</TableCell>
												<TableCell sx={{ color: colors.bad }}>−{currency(refund.amount)}</TableCell>
												<TableCell colSpan={2} />
											</TableRow>
										))}
										</Fragment>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					</Stack>
				</Paper>
			)}

			<Menu anchorEl={invoiceMenu?.anchor} open={invoiceMenu !== null} onClose={() => setInvoiceMenu(null)}>
				{canAdjust && (
					<MenuItem
						onClick={() => {
							if (invoiceMenu) openAdjustmentDialog(invoiceMenu.invoice);
							setInvoiceMenu(null);
						}}
					>
						Adjust
					</MenuItem>
				)}
				{canWaive && (
					<MenuItem
						disabled={!invoiceMenu || invoiceMenu.invoice.outstanding <= 0}
						onClick={() => {
							if (invoiceMenu) openWaiverDialog(invoiceMenu.invoice);
							setInvoiceMenu(null);
						}}
					>
						Waive
					</MenuItem>
				)}
			</Menu>

			{/* Corrections: the payment is picked inside the dialog, so the rows themselves stay read-only. */}
			<Menu anchorEl={paymentMenuAnchor} open={paymentMenuAnchor !== null} onClose={() => setPaymentMenuAnchor(null)}>
				{canRefund && (
					<MenuItem onClick={() => openPaymentAction("refund")} disabled={clearedPayments.length === 0}>
						<ListItemText primary="Refund" secondary="Money was given back to the parent" />
					</MenuItem>
				)}
				{canCancelPayment && (
					<MenuItem onClick={() => openPaymentAction("cancel")} disabled={clearedPayments.length === 0}>
						<ListItemText primary="Cancel payment" secondary="It was entered by mistake" />
					</MenuItem>
				)}
				{canCollect && (
					<MenuItem onClick={() => openPaymentAction("bounce")} disabled={bounceablePayments.length === 0}>
						<ListItemText primary="Mark bounced" secondary="The bank did not clear a cheque or transfer" />
					</MenuItem>
				)}
			</Menu>

			<Dialog open={assignDialogOpen} onClose={() => setAssignDialogOpen(false)} component="form" onSubmit={handleAssign} fullWidth maxWidth="xs">
				<DialogTitle>Assign fee</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Fee structure" value={feeStructureId} onChange={(e) => setFeeStructureId(e.target.value)} required fullWidth>
							{feeStructures.filter((structure) => !isHostel(structure.id)).map((structure) => (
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

			<Dialog open={paymentAction === "refund"} onClose={() => setPaymentAction(null)} component="form" onSubmit={handleRefund} fullWidth maxWidth="xs">
				<DialogTitle>Refund a payment</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						{paymentSelect(clearedPayments)}
						<TextField select label="Invoice" value={refundInvoiceId} onChange={(e) => setRefundInvoiceId(e.target.value)} required fullWidth>
							{invoices.map((invoice) => (
								<MenuItem key={invoice.id} value={invoice.id}>
									{invoice.invoiceNumber} (paid {invoice.amountPaid})
								</MenuItem>
							))}
						</TextField>
						<TextField label="Amount" type="number" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} required fullWidth />
						<FormControl required>
							<FormLabel id="refund-still-owed">Does the student still owe this amount?</FormLabel>
							<RadioGroup aria-labelledby="refund-still-owed" value={refundStillOwed} onChange={(e) => setRefundStillOwed(e.target.value as "yes" | "no")}>
								<FormControlLabel value="no" disabled={!canAdjust} control={<Radio size="small" />} label="No, reduce the invoice by it" />
								<FormControlLabel value="yes" control={<Radio size="small" />} label="Yes, they will pay it again" />
							</RadioGroup>
							{!canAdjust && <FormHelperText>Reducing the invoice needs permission to adjust invoices.</FormHelperText>}
						</FormControl>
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
					<Button onClick={() => setPaymentAction(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !actionPayment || !refundInvoiceId || !refundAmount || !refundReason || !refundApprovedBy || !refundStillOwed}>
						Refund
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={paymentAction === "bounce"} onClose={() => setPaymentAction(null)} component="form" onSubmit={handleBounce} fullWidth maxWidth="xs">
				<DialogTitle>Mark a payment bounced</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Alert severity="warning">The invoices it paid become unpaid again. This can't be undone.</Alert>
						{paymentSelect(bounceablePayments)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setPaymentAction(null)}>Back</Button>
					<Button type="submit" variant="contained" color="error" disabled={submitting || !actionPayment}>
						Mark bounced
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={paymentAction === "cancel"} onClose={() => setPaymentAction(null)} component="form" onSubmit={handleCancelPayment} fullWidth maxWidth="xs">
				<DialogTitle>Cancel a payment</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Alert severity="warning">
							This reverses the payment in the books and marks the receipt cancelled. It does not return any money
							{actionPayment?.paymentMethod === "ONLINE" ? " - an online (gateway) payment must be refunded through the gateway separately" : ""}. The receipt number is not reused.
						</Alert>
						{paymentSelect(clearedPayments)}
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
					<Button onClick={() => setPaymentAction(null)}>Back</Button>
					<Button type="submit" variant="contained" color="error" disabled={submitting || !actionPayment || !cancelReason.trim() || !cancelApprovedBy}>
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
