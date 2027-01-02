import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useCan } from "../../auth/useCan";
import { ApiError } from "../../api/client";
import { closeStaffLoan, createStaffLoan, getStaffLoan, type StaffLoanResponse, type StaffLoanType } from "../../api/payrollLoans";
import { useBackTarget } from "../../utils/useBackTarget";
import { PayrollPageHeader } from "./PayrollPageHeader";
import { LOAN_TYPE_LABELS, money } from "./format";
import { useStaffOptions } from "./useStaffOptions";

const FORM_WIDTH = 640;

function monthOf(isoDate: string): string {
	return isoDate.slice(0, 7);
}

function currentMonthInput(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** The loan named in the URL. */
function useLoan(): { loan: StaffLoanResponse | null; loadError: string | null } {
	const { loanId } = useParams();
	const [loan, setLoan] = useState<StaffLoanResponse | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		setLoan(null);
		setLoadError(null);
		getStaffLoan(Number(loanId))
			.then((result) => {
				if (!cancelled) setLoan(result);
			})
			.catch((err) => {
				if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Failed to load the loan");
			});
		return () => {
			cancelled = true;
		};
	}, [loanId]);

	return { loan, loadError };
}

export function NewLoanPage() {
	const navigate = useNavigate();
	const backTo = useBackTarget("/payroll/loans").path;
	const canManage = useCan("PAYROLL_MANAGE");
	const { options, error: staffError } = useStaffOptions(canManage);
	const [staffId, setStaffId] = useState("");
	const [loanType, setLoanType] = useState<StaffLoanType>("LOAN");
	const [principal, setPrincipal] = useState("");
	const [installment, setInstallment] = useState("");
	const [startMonth, setStartMonth] = useState(currentMonthInput());
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		setBusy(true);
		try {
			await createStaffLoan({
				staffProfileId: Number(staffId),
				loanType,
				principal: Number(principal),
				monthlyInstallment: Number(installment),
				startMonth: `${startMonth}-01`,
				note: note.trim() || null,
			});
			navigate(backTo);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create the loan");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PayrollPageHeader title="New loan or advance" backTo={backTo} backLabel="Back to loans" />
				{!canManage ? (
					<Alert severity="info">You don't have permission to add loans.</Alert>
				) : (
					<Stack component="form" spacing={2} onSubmit={handleSubmit} sx={{ maxWidth: FORM_WIDTH }}>
						{(error ?? staffError) && <Alert severity="error">{error ?? staffError}</Alert>}
						<TextField select label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)} required fullWidth>
							{options.map((option) => (
								<MenuItem key={option.id} value={String(option.id)}>
									{option.label}
								</MenuItem>
							))}
						</TextField>
						<TextField select label="Type" value={loanType} onChange={(e) => setLoanType(e.target.value as StaffLoanType)} fullWidth>
							<MenuItem value="LOAN">Loan</MenuItem>
							<MenuItem value="ADVANCE">Salary advance</MenuItem>
						</TextField>
						<TextField
							label="Principal"
							type="number"
							value={principal}
							onChange={(e) => setPrincipal(e.target.value)}
							required
							slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
						/>
						<TextField
							label="Monthly instalment"
							type="number"
							value={installment}
							onChange={(e) => setInstallment(e.target.value)}
							required
							helperText="Cannot exceed the principal."
							slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
						/>
						<TextField
							label="Recovery starts"
							type="month"
							value={startMonth}
							onChange={(e) => setStartMonth(e.target.value)}
							required
							helperText="The current month or later."
							slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: currentMonthInput() } }}
						/>
						<TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { maxLength: 255 } }} />
						<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
							<Button onClick={() => navigate(backTo)}>Cancel</Button>
							<Button type="submit" variant="contained" disabled={busy || !staffId}>
								Create
							</Button>
						</Stack>
					</Stack>
				)}
			</Stack>
		</Paper>
	);
}

export function CloseLoanPage() {
	const navigate = useNavigate();
	const backTo = useBackTarget("/payroll/loans").path;
	const canManage = useCan("PAYROLL_MANAGE");
	const { loan, loadError } = useLoan();
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!loan) return;
		setError(null);
		setBusy(true);
		try {
			await closeStaffLoan(loan.id, note);
			navigate(backTo);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to close the loan");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PayrollPageHeader title={loan ? `Close loan for ${loan.staffName}` : "Close loan"} backTo={backTo} backLabel="Back to loans" />
				{loadError && <Alert severity="error">{loadError}</Alert>}
				{!canManage ? (
					<Alert severity="info">You don't have permission to close loans.</Alert>
				) : loan && loan.status !== "ACTIVE" ? (
					<Alert severity="info">This loan is no longer active.</Alert>
				) : loan ? (
					<Stack component="form" spacing={2} onSubmit={handleSubmit} sx={{ maxWidth: FORM_WIDTH }}>
						{error && <Alert severity="error">{error}</Alert>}
						<Alert severity="warning">
							Closing stops payroll recovery. Outstanding balance: {money(loan.outstanding)}. Use this when the balance was written off or settled
							outside payroll.
						</Alert>
						<TextField
							label="Reason"
							value={note}
							onChange={(e) => setNote(e.target.value)}
							required
							fullWidth
							slotProps={{ htmlInput: { maxLength: 255 } }}
						/>
						<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
							<Button onClick={() => navigate(backTo)}>Keep open</Button>
							<Button type="submit" variant="contained" disabled={busy || !note.trim()}>
								Close loan
							</Button>
						</Stack>
					</Stack>
				) : null}
			</Stack>
		</Paper>
	);
}

export function LoanDetailPage() {
	const backTo = useBackTarget("/payroll/loans").path;
	const { loan, loadError } = useLoan();

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PayrollPageHeader title={loan ? `${LOAN_TYPE_LABELS[loan.loanType]} - ${loan.staffName}` : "Loan"} backTo={backTo} backLabel="Back to loans" />
				{loadError && <Alert severity="error">{loadError}</Alert>}
				{loan && (
					<>
						<Typography variant="body2">
							Principal {money(loan.principal)}, instalment {money(loan.monthlyInstallment)} from {monthOf(loan.startMonth)}. Recovered{" "}
							{money(loan.recoveredAmount)}, outstanding {money(loan.outstanding)}.
						</Typography>
						{loan.note && <Typography variant="body2">Note: {loan.note}</Typography>}
						{loan.closeNote && <Typography variant="body2">Closed: {loan.closeNote}</Typography>}
						{loan.recoveries.length === 0 ? (
							<Alert severity="info">Nothing recovered yet. Recoveries appear once a payroll run is approved.</Alert>
						) : (
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Month</TableCell>
										<TableCell align="right">Recovered</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{loan.recoveries.map((recovery) => (
										<TableRow key={recovery.id}>
											<TableCell>{monthOf(recovery.recoveryMonth)}</TableCell>
											<TableCell align="right">{money(recovery.amount)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}
					</>
				)}
			</Stack>
		</Paper>
	);
}
