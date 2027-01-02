import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import {
	cancelStaffLoan,
	listStaffLoans,
	type StaffLoanResponse,
	type StaffLoanStatus,
} from "../../api/payrollLoans";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { PayrollPageHeader } from "./PayrollPageHeader";
import { LOAN_TYPE_LABELS, money } from "./format";
import { inCampusOrNone } from "./useStaffOptions";

const STATUSES: StaffLoanStatus[] = ["ACTIVE", "CLOSED", "CANCELLED"];

function statusColor(status: StaffLoanStatus): "success" | "default" | "warning" {
	if (status === "ACTIVE") return "success";
	if (status === "CANCELLED") return "warning";
	return "default";
}

/**
 * Staff loans and salary advances. The monthly instalment is deducted automatically on each payslip (never prorated, and
 * reduced if it would push net pay below zero); it is only recorded against the loan when that payroll run is approved.
 */
export function StaffLoansPanel() {
	const [loans, setLoans] = useState<StaffLoanResponse[]>([]);
	const navigate = useNavigate();
	// The filter lives in the URL so Back from a loan returns to the same list.
	const [params, setParams] = useSearchParams();
	const requested = params.get("status");
	const statusFilter: StaffLoanStatus | "ALL" = requested === "ALL" ? "ALL" : (STATUSES.find((s) => s === requested) ?? "ACTIVE");
	const [error, setError] = useState<string | null>(null);

	const campusId = useSelectedCampusId();
	const visible = inCampusOrNone(loans, campusId);
	const request = useRef(0);

	// Only the latest request may fill the list: a slow answer for an earlier status is dropped.
	function refresh() {
		const mine = ++request.current;
		listStaffLoans(statusFilter === "ALL" ? {} : { status: statusFilter })
			.then((result) => {
				if (mine !== request.current) return;
				setLoans(result);
				setError(null);
			})
			.catch((err) => mine === request.current && setError(err instanceof ApiError ? err.message : "Failed to load loans"));
	}

	useEffect(refresh, [statusFilter]);

	function open(path: string) {
		navigate(path, { state: { backTo: `/payroll/loans?status=${statusFilter}` } });
	}

	async function handleCancel(loan: StaffLoanResponse) {
		if (!window.confirm(`Cancel this ${LOAN_TYPE_LABELS[loan.loanType].toLowerCase()} for ${loan.staffName}? Nothing has been recovered yet.`)) return;
		setError(null);
		try {
			await cancelStaffLoan(loan.id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to cancel the loan");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PayrollPageHeader title="Staff loans and advances">
					<Stack direction="row" spacing={2}>
						<TextField
							select
							size="small"
							label="Status"
							value={statusFilter}
							onChange={(e) => setParams({ status: e.target.value }, { replace: true })}
							sx={{ minWidth: 150 }}
						>
							<MenuItem value="ACTIVE">Active</MenuItem>
							<MenuItem value="CLOSED">Closed</MenuItem>
							<MenuItem value="CANCELLED">Cancelled</MenuItem>
							<MenuItem value="ALL">All</MenuItem>
						</TextField>
						<Can anyOf={["PAYROLL_MANAGE"]}>
							<Button variant="contained" onClick={() => open("/payroll/loans/new")}>
								New loan
							</Button>
						</Can>
					</Stack>
				</PayrollPageHeader>
				{error && <Alert severity="error">{error}</Alert>}
				<Alert severity="info">
					The instalment is deducted from each payslip from the start month until the loan is repaid. It is not prorated, and is reduced when it
					would take net pay below zero. A recovery counts only once the payroll run is approved.
				</Alert>
				{visible.length === 0 ? (
					<Alert severity="info">No loans to show.</Alert>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Staff</TableCell>
								<TableCell>Type</TableCell>
								<TableCell align="right">Principal</TableCell>
								<TableCell align="right">Instalment</TableCell>
								<TableCell align="right">Recovered</TableCell>
								<TableCell align="right">Outstanding</TableCell>
								<TableCell>Status</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{visible.map((loan) => (
								<TableRow key={loan.id}>
									<TableCell>
										{loan.staffName} ({loan.employeeCode})
									</TableCell>
									<TableCell>{LOAN_TYPE_LABELS[loan.loanType]}</TableCell>
									<TableCell align="right">{money(loan.principal)}</TableCell>
									<TableCell align="right">{money(loan.monthlyInstallment)}</TableCell>
									<TableCell align="right">{money(loan.recoveredAmount)}</TableCell>
									<TableCell align="right">{money(loan.outstanding)}</TableCell>
									<TableCell>
										<Chip label={loan.status} size="small" color={statusColor(loan.status)} />
									</TableCell>
									<TableCell align="right">
										<Button size="small" onClick={() => open(`/payroll/loans/${loan.id}`)}>
											Details
										</Button>
										{loan.status === "ACTIVE" && (
											<Can anyOf={["PAYROLL_MANAGE"]}>
												{loan.recoveredAmount === 0 && (
													<Button size="small" onClick={() => handleCancel(loan)}>
														Cancel
													</Button>
												)}
												<Button size="small" onClick={() => open(`/payroll/loans/${loan.id}/close`)}>
													Close
												</Button>
											</Can>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Stack>
		</Paper>
	);
}
