import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import { getFeeClearance, type FeeClearanceStatus, type FeeClearanceStepKey, type FeeClearanceViewResponse } from "../../api/admission";
import { getStudentAdmissionFeeRecord, type StudentAdmissionFeeRecord } from "../../api/admissions";
import { ApiError } from "../../api/client";
import type { StudentEnrollmentResponse } from "../../api/enrollments";
import { Can } from "../../auth/Can";
import { feeModeLabel } from "../admissions/feeModes";
import { CollectFeeDialog } from "../fees/CollectFeeDialog";

const STEP_LABEL: Record<FeeClearanceStepKey, string> = {
	ENROLLED: "Enrolled",
	FEES_ASSIGNED: "Fees assigned",
	INVOICES_CREATED: "Invoices created",
	FIRST_PAYMENT: "First payment",
};

const STATUS_LABEL: Record<FeeClearanceStatus, string> = {
	NOT_REQUIRED: "No admission fee",
	PENDING: "Admission fee pending",
	CLEARED: "Admission fee cleared",
	EXEMPTED: "Admission fee exempted",
};

const STATUS_COLOR: Record<FeeClearanceStatus, "default" | "warning" | "success" | "info"> = {
	NOT_REQUIRED: "default",
	PENDING: "warning",
	CLEARED: "success",
	EXEMPTED: "info",
};

function currency(amount: number): string {
	return `₹${amount.toLocaleString("en-IN")}`;
}

function formatDate(iso: string): string {
	return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatInstant(iso: string): string {
	return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

interface Props {
	enrollment: StudentEnrollmentResponse;
	/** Called after the Collect dialog closes, so the page can re-read the enrollment's own status. */
	onChanged?: () => void;
}

/** The current enrollment's admission-fee standing: the four steps, the admission invoices still owing, and a status chip. The caller wraps it in ModuleEnabled FEES and Can FEE_VIEW (the endpoint needs FEE_VIEW). Hidden while the status is NOT_REQUIRED and the mode is OFF, so a school not using the workflow sees nothing. */
export function AdmissionFeeCard({ enrollment, onChanged }: Props) {
	const [view, setView] = useState<FeeClearanceViewResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [applicantFee, setApplicantFee] = useState<StudentAdmissionFeeRecord | null>(null);
	const [collectOpen, setCollectOpen] = useState(false);
	// True when the dialog was opened by "Assign fee" (jump to the assign form) rather than "Collect".
	const [assignMode, setAssignMode] = useState(false);

	const load = useCallback(() => {
		getFeeClearance(enrollment.studentId, enrollment.id)
			.then((response) => {
				setView(response);
				setError(null);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load admission fee status"));
	}, [enrollment.studentId, enrollment.id]);

	useEffect(load, [load]);

	// Fee noted at the applicant stage - informational only. The endpoint needs a fee-view permission, so a 403 (or any
	// failed read) just hides the line - never an error.
	useEffect(() => {
		let cancelled = false;
		getStudentAdmissionFeeRecord(enrollment.studentId)
			.then((record) => {
				if (!cancelled) setApplicantFee(record?.amount != null ? record : null);
			})
			.catch(() => {
				if (!cancelled) setApplicantFee(null);
			});
		return () => {
			cancelled = true;
		};
	}, [enrollment.studentId]);

	const applicantFeeLine = applicantFee && applicantFee.amount != null && (
		<Typography variant="body2" color="text.secondary" data-testid="applicant-admission-fee">
			Paid at admission: {currency(applicantFee.amount)}
			{applicantFee.mode ? ` via ${feeModeLabel(applicantFee.mode)}` : ""}
			{applicantFee.paidOn ? ` on ${formatDate(applicantFee.paidOn)}` : ""}
			{applicantFee.reference ? `, ref ${applicantFee.reference}` : ""} (for records only)
		</Typography>
	);

	function closeCollect() {
		setCollectOpen(false);
		load();
		onChanged?.();
	}

	if (error) {
		return <Alert severity="error">{error}</Alert>;
	}
	if (!view || (view.status === "NOT_REQUIRED" && view.mode === "OFF")) {
		return applicantFeeLine ? <Paper sx={{ p: 3 }}>{applicantFeeLine}</Paper> : null;
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="subtitle1">Admission fee</Typography>
					<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
						<Chip label={STATUS_LABEL[view.status]} color={STATUS_COLOR[view.status]} size="small" />
						{/* Student-level extras (a one-off fee, a top-up for a late joiner) are assigned here, whatever the admission status. */}
						<Can anyOf={["FEE_ASSIGNMENT_MANAGE"]}>
							<Button
								size="small"
								variant="outlined"
								startIcon={<AddIcon />}
								onClick={() => {
									setAssignMode(true);
									setCollectOpen(true);
								}}
							>
								Assign fee
							</Button>
						</Can>
						{view.status === "PENDING" && (
							<Can anyOf={["FEE_COLLECT"]}>
								<Button
									size="small"
									variant="contained"
									onClick={() => {
										setAssignMode(false);
										setCollectOpen(true);
									}}
								>
									Collect
								</Button>
							</Can>
						)}
					</Stack>
				</Box>

				<Stack direction="row" spacing={3} sx={{ flexWrap: "wrap" }}>
					{view.steps.map((step) => (
						<Stack key={step.key} direction="row" spacing={1} sx={{ alignItems: "center" }} data-testid={`admission-step-${step.key}`}>
							{step.done ? <CheckCircleIcon color="success" fontSize="small" /> : <RadioButtonUncheckedIcon color="disabled" fontSize="small" />}
							<Box>
								<Typography variant="body2">{STEP_LABEL[step.key]}</Typography>
								<Typography variant="caption" color="text.secondary">
									{step.done ? (step.at ? formatInstant(step.at) : "Done") : "Not yet"}
								</Typography>
							</Box>
						</Stack>
					))}
				</Stack>

				{applicantFeeLine}

				{view.invoices.length > 0 && (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Invoice</TableCell>
								<TableCell>Due</TableCell>
								<TableCell align="right">Total</TableCell>
								<TableCell align="right">Paid</TableCell>
								<TableCell align="right">Outstanding</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{view.invoices.map((invoice) => (
								<TableRow key={invoice.id}>
									<TableCell>{invoice.number}</TableCell>
									<TableCell>{formatDate(invoice.dueDate)}</TableCell>
									<TableCell align="right">{currency(invoice.total)}</TableCell>
									<TableCell align="right">{currency(invoice.paid)}</TableCell>
									<TableCell align="right">{currency(invoice.outstanding)}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Stack>

			<CollectFeeDialog
				open={collectOpen}
				onClose={closeCollect}
				startWithAssign={assignMode}
				target={{ studentEnrollmentId: enrollment.id, academicYearId: enrollment.academicYearId, schoolClassId: enrollment.schoolClassId }}
			/>
		</Paper>
	);
}
