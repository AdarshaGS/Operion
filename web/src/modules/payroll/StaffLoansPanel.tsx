import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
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
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { listPersons, type PersonResponse } from "../../api/persons";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import {
	cancelStaffLoan,
	closeStaffLoan,
	createStaffLoan,
	getStaffLoan,
	listStaffLoans,
	type StaffLoanResponse,
	type StaffLoanStatus,
	type StaffLoanType,
} from "../../api/payrollLoans";
import { money } from "./format";

const TYPE_LABELS: Record<StaffLoanType, string> = { LOAN: "Loan", ADVANCE: "Salary advance" };

function statusColor(status: StaffLoanStatus): "success" | "default" | "warning" {
	if (status === "ACTIVE") return "success";
	if (status === "CANCELLED") return "warning";
	return "default";
}

function monthOf(isoDate: string): string {
	return isoDate.slice(0, 7);
}

function currentMonthInput(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Staff loans and salary advances. The monthly instalment is deducted automatically on each payslip (never prorated, and
 * reduced if it would push net pay below zero); it is only recorded against the loan when that payroll run is approved.
 */
export function StaffLoansPanel() {
	const [loans, setLoans] = useState<StaffLoanResponse[]>([]);
	const [statusFilter, setStatusFilter] = useState<StaffLoanStatus | "ALL">("ACTIVE");
	const [staff, setStaff] = useState<StaffProfileResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [detail, setDetail] = useState<StaffLoanResponse | null>(null);
	const [closing, setClosing] = useState<StaffLoanResponse | null>(null);

	function refresh() {
		listStaffLoans(statusFilter === "ALL" ? {} : { status: statusFilter })
			.then(setLoans)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load loans"));
	}

	useEffect(refresh, [statusFilter]);

	function openCreate() {
		// Staff names are a convenience: without HR_VIEW the picker is empty and the manager cannot add a loan.
		listStaffProfiles().then(setStaff).catch(() => {});
		listPersons().then(setPersons).catch(() => {});
		setCreateOpen(true);
	}

	async function openDetail(loan: StaffLoanResponse) {
		setError(null);
		try {
			setDetail(await getStaffLoan(loan.id));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to load the loan");
		}
	}

	async function handleCancel(loan: StaffLoanResponse) {
		if (!window.confirm(`Cancel this ${TYPE_LABELS[loan.loanType].toLowerCase()} for ${loan.staffName}? Nothing has been recovered yet.`)) return;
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
				<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
					<Typography variant="h6">Staff loans and advances</Typography>
					<Stack direction="row" spacing={2}>
						<TextField
							select
							size="small"
							label="Status"
							value={statusFilter}
							onChange={(e) => setStatusFilter(e.target.value as StaffLoanStatus | "ALL")}
							sx={{ minWidth: 150 }}
						>
							<MenuItem value="ACTIVE">Active</MenuItem>
							<MenuItem value="CLOSED">Closed</MenuItem>
							<MenuItem value="CANCELLED">Cancelled</MenuItem>
							<MenuItem value="ALL">All</MenuItem>
						</TextField>
						<Can anyOf={["PAYROLL_MANAGE"]}>
							<Button variant="contained" onClick={openCreate}>
								New loan
							</Button>
						</Can>
					</Stack>
				</Stack>
				{error && <Alert severity="error">{error}</Alert>}
				<Alert severity="info">
					The instalment is deducted from each payslip from the start month until the loan is repaid. It is not prorated, and is reduced when it
					would take net pay below zero. A recovery counts only once the payroll run is approved.
				</Alert>
				{loans.length === 0 ? (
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
							{loans.map((loan) => (
								<TableRow key={loan.id}>
									<TableCell>
										{loan.staffName} ({loan.employeeCode})
									</TableCell>
									<TableCell>{TYPE_LABELS[loan.loanType]}</TableCell>
									<TableCell align="right">{money(loan.principal)}</TableCell>
									<TableCell align="right">{money(loan.monthlyInstallment)}</TableCell>
									<TableCell align="right">{money(loan.recoveredAmount)}</TableCell>
									<TableCell align="right">{money(loan.outstanding)}</TableCell>
									<TableCell>
										<Chip label={loan.status} size="small" color={statusColor(loan.status)} />
									</TableCell>
									<TableCell align="right">
										<Button size="small" onClick={() => openDetail(loan)}>
											Details
										</Button>
										{loan.status === "ACTIVE" && (
											<Can anyOf={["PAYROLL_MANAGE"]}>
												{loan.recoveredAmount === 0 && (
													<Button size="small" onClick={() => handleCancel(loan)}>
														Cancel
													</Button>
												)}
												<Button size="small" onClick={() => setClosing(loan)}>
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
			{createOpen && (
				<CreateLoanDialog
					staff={staff}
					persons={persons}
					onCancel={() => setCreateOpen(false)}
					onCreated={() => {
						setCreateOpen(false);
						refresh();
					}}
				/>
			)}
			{closing && (
				<CloseLoanDialog
					loan={closing}
					onCancel={() => setClosing(null)}
					onClosed={() => {
						setClosing(null);
						refresh();
					}}
				/>
			)}
			{detail && <LoanDetailDialog loan={detail} onClose={() => setDetail(null)} />}
		</Paper>
	);
}

function CreateLoanDialog({
	staff,
	persons,
	onCancel,
	onCreated,
}: {
	staff: StaffProfileResponse[];
	persons: PersonResponse[];
	onCancel: () => void;
	onCreated: () => void;
}) {
	const [staffId, setStaffId] = useState("");
	const [loanType, setLoanType] = useState<StaffLoanType>("LOAN");
	const [principal, setPrincipal] = useState("");
	const [installment, setInstallment] = useState("");
	const [startMonth, setStartMonth] = useState(currentMonthInput());
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	function nameOf(profile: StaffProfileResponse): string {
		const person = persons.find((p) => p.id === profile.personId);
		return `${person ? `${person.firstName} ${person.lastName}` : `Person #${profile.personId}`} (${profile.employeeCode})`;
	}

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
			onCreated();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create the loan");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open onClose={onCancel} fullWidth maxWidth="sm">
			<form onSubmit={handleSubmit}>
				<DialogTitle>New loan or advance</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <Alert severity="error">{error}</Alert>}
						<TextField select label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)} required fullWidth>
							{staff
								.filter((s) => s.status === "ACTIVE" || s.status === "ON_LEAVE")
								.map((s) => (
									<MenuItem key={s.id} value={String(s.id)}>
										{nameOf(s)}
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
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={onCancel}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={busy || !staffId}>
						Create
					</Button>
				</DialogActions>
			</form>
		</Dialog>
	);
}

function CloseLoanDialog({ loan, onCancel, onClosed }: { loan: StaffLoanResponse; onCancel: () => void; onClosed: () => void }) {
	const [note, setNote] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		setBusy(true);
		try {
			await closeStaffLoan(loan.id, note);
			onClosed();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to close the loan");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open onClose={onCancel} fullWidth maxWidth="sm">
			<form onSubmit={handleSubmit}>
				<DialogTitle>Close loan for {loan.staffName}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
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
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={onCancel}>Keep open</Button>
					<Button type="submit" variant="contained" disabled={busy || !note.trim()}>
						Close loan
					</Button>
				</DialogActions>
			</form>
		</Dialog>
	);
}

function LoanDetailDialog({ loan, onClose }: { loan: StaffLoanResponse; onClose: () => void }) {
	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="sm">
			<DialogTitle>
				{TYPE_LABELS[loan.loanType]} - {loan.staffName}
			</DialogTitle>
			<DialogContent>
				<Stack spacing={1} sx={{ mt: 1 }}>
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
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Close</Button>
			</DialogActions>
		</Dialog>
	);
}
