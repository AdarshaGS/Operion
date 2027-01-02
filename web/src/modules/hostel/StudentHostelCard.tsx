import { useEffect, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import type { StudentEnrollmentResponse } from "../../api/enrollments";
import { listStudentStays, type StayResponse } from "../../api/hostels";
import { listInvoices, type InvoiceResponse } from "../../api/invoices";
import { Can } from "../../auth/Can";
import { ModuleEnabled } from "../../auth/ModuleEnabled";
import { collectFeeLink } from "../fees/collectFeeLink";
import { currency } from "../fees/money";

interface Props {
	studentId: number;
	/** The current enrollment, whose hostel invoices are shown; null when there is none. */
	enrollment: StudentEnrollmentResponse | null;
	/** Shown as the heading of the collect page. */
	studentName?: string;
}

/** A student's current hostel bed, earlier stays and this year's hostel invoices. The server leaves out hostels the viewer may not see. */
export function StudentHostelCard({ studentId, enrollment, studentName }: Props) {
	const [stays, setStays] = useState<StayResponse[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		listStudentStays(studentId)
			.then(setStays)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the hostel record"));
	}, [studentId]);

	const current = stays?.find((stay) => stay.status === "ACTIVE") ?? null;
	const past = stays?.filter((stay) => stay.status !== "ACTIVE") ?? [];

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={1}>
				<Typography variant="h6">Hostel</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				{stays && !current && <Typography color="text.secondary">No current hostel stay to show.</Typography>}
				{current && (
					<Typography>
						<Link component={RouterLink} to={`/hostel/${current.hostelId}`}>
							{current.hostelName}
						</Link>
						, room {current.roomNumber}, bed {current.bedLabel} (since {current.fromDate})
					</Typography>
				)}
				{past.length > 0 && (
					<>
						<Typography variant="subtitle2" sx={{ pt: 1 }}>
							Earlier stays
						</Typography>
						{past.map((stay) => (
							<Typography key={stay.id} variant="body2">
								<Link component={RouterLink} to={`/hostel/${stay.hostelId}`}>
									{stay.hostelName}
								</Link>
								, room {stay.roomNumber}, bed {stay.bedLabel}: {stay.fromDate} to {stay.toDate ?? "-"}
								{stay.endReason ? ` (${stay.endReason})` : ""}
							</Typography>
						))}
					</>
				)}
				{enrollment && (
					<ModuleEnabled module="FEES">
						<Can anyOf={["FEE_VIEW"]}>
							<HostelInvoices enrollment={enrollment} studentName={studentName} />
						</Can>
					</ModuleEnabled>
				)}
			</Stack>
		</Paper>
	);
}

function HostelInvoices({ enrollment, studentName }: { enrollment: StudentEnrollmentResponse; studentName?: string }) {
	const navigate = useNavigate();
	const [invoices, setInvoices] = useState<InvoiceResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		setInvoices([]);
		setError(null);
		listInvoices(enrollment.id)
			.then((all) => {
				if (!cancelled) setInvoices(all.filter((invoice) => invoice.feeCategoryType === "HOSTEL"));
			})
			.catch((err) => {
				if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load the hostel invoices");
			});
		return () => {
			cancelled = true;
		};
	}, [enrollment.id]);

	if (error) return <Alert severity="error">{error}</Alert>;
	if (invoices.length === 0) return null;

	function collect() {
		navigate(
			...collectFeeLink(
				{ studentEnrollmentId: enrollment.id, academicYearId: enrollment.academicYearId, schoolClassId: enrollment.schoolClassId },
				{ studentLabel: studentName, backTo: `/students/${enrollment.studentId}` },
			),
		);
	}

	return (
		<>
			<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", pt: 1 }}>
				<Typography variant="subtitle2">Hostel fee</Typography>
				{invoices.some((invoice) => invoice.outstanding > 0) && (
					<Can anyOf={["FEE_COLLECT"]}>
						<Button size="small" variant="contained" aria-label="Collect hostel fee" onClick={collect}>
							Collect
						</Button>
					</Can>
				)}
			</Box>
			<TableContainer>
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Fee</TableCell>
							<TableCell>Invoice</TableCell>
							<TableCell>Due</TableCell>
							<TableCell align="right">Total</TableCell>
							<TableCell align="right">Paid</TableCell>
							<TableCell align="right">Outstanding</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{invoices.map((invoice) => (
							<TableRow key={invoice.id}>
								<TableCell>{invoice.feeCategoryName}</TableCell>
								<TableCell>{invoice.invoiceNumber}</TableCell>
								<TableCell>{invoice.dueDate}</TableCell>
								<TableCell align="right">{currency(invoice.totalAmount)}</TableCell>
								<TableCell align="right">{currency(invoice.amountPaid)}</TableCell>
								<TableCell align="right">{currency(invoice.outstanding)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</TableContainer>
		</>
	);
}
