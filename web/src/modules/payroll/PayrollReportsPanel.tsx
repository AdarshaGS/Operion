import { useEffect, useState } from "react";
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
import { useAuth } from "../../auth/AuthContext";
import { listPayrollRuns, type PayrollRunResponse } from "../../api/payroll";
import {
	downloadBankFile,
	downloadSalaryRegister,
	getBankFilePreview,
	getComponentSummary,
	getDepartmentSummary,
	type BankFilePreview,
	type ComponentTotal,
	type DepartmentTotal,
} from "../../api/payrollReports";
import { money, monthLabel } from "./format";
import { PayrollPageHeader } from "./PayrollPageHeader";

export function PayrollReportsPanel() {
	const { hasAnyPermission } = useAuth();
	const canBankFile = hasAnyPermission(["PAYROLL_MANAGE"]) && hasAnyPermission(["HR_PAYROLL_VIEW"]);
	const [runs, setRuns] = useState<PayrollRunResponse[]>([]);
	const [runId, setRunId] = useState<number | null>(null);
	const [components, setComponents] = useState<ComponentTotal[]>([]);
	const [departments, setDepartments] = useState<DepartmentTotal[]>([]);
	const [bank, setBank] = useState<BankFilePreview | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		listPayrollRuns().then((all) => {
			setRuns(all);
			setRunId((current) => current ?? all[0]?.id ?? null);
		}).catch((e: Error) => setError(e.message));
	}, []);

	const run = runs.find((r) => r.id === runId) ?? null;
	const bankFileAvailable = canBankFile && run?.status === "FINALIZED";

	useEffect(() => {
		if (runId === null) return;
		let cancelled = false;
		setError(null);
		setBank(null);
		setComponents([]);
		setDepartments([]);
		Promise.all([getComponentSummary(runId), getDepartmentSummary(runId)])
			.then(([c, d]) => { if (!cancelled) { setComponents(c); setDepartments(d); } })
			.catch((e: Error) => { if (!cancelled) setError(e.message); });
		if (bankFileAvailable) {
			getBankFilePreview(runId).then((b) => { if (!cancelled) setBank(b); }).catch((e: Error) => { if (!cancelled) setError(e.message); });
		}
		return () => { cancelled = true; };
	}, [runId, bankFileAvailable]);

	async function download(action: (id: number) => Promise<void>) {
		if (runId === null) return;
		try {
			await action(runId);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	return (
		<Stack spacing={2}>
			<PayrollPageHeader title="Payroll reports" />
			{error && <Alert severity="error">{error}</Alert>}
			<Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
				<TextField select size="small" label="Payroll run" sx={{ minWidth: 260 }} value={runId ?? ""}
					onChange={(e) => setRunId(Number(e.target.value))}>
					{runs.map((r) => (
						<MenuItem key={r.id} value={r.id}>{monthLabel(r.payYear, r.payMonth)} ({r.status})</MenuItem>
					))}
				</TextField>
				<Button variant="outlined" disabled={runId === null} onClick={() => download(downloadSalaryRegister)}>
					Download salary register
				</Button>
				{bankFileAvailable && (
					<Button variant="outlined" disabled={runId === null} onClick={() => download(downloadBankFile)}>
						Download bank transfer file
					</Button>
				)}
			</Stack>
			{bankFileAvailable && bank && bank.missing.length > 0 && (
				<Alert severity="warning">
					{bank.missing.length} staff left out of the bank file for missing bank details:{" "}
					{bank.missing.map((m) => `${m.staffName} (${m.employeeCode})`).join(", ")}
				</Alert>
			)}
			{run && (
				<>
					<Typography variant="h6">By component</Typography>
					<Paper variant="outlined">
						<Table size="small">
							<TableHead>
								<TableRow><TableCell>Component</TableCell><TableCell>Type</TableCell><TableCell align="right">Staff</TableCell><TableCell align="right">Total</TableCell></TableRow>
							</TableHead>
							<TableBody>
								{components.map((c) => (
									<TableRow key={`${c.type}-${c.label}`}>
										<TableCell>{c.label}</TableCell><TableCell>{c.type === "EARNING" ? "Earning" : "Deduction"}</TableCell>
										<TableCell align="right">{c.count}</TableCell><TableCell align="right">{money(c.total)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</Paper>
					<Typography variant="h6">By department</Typography>
					<Paper variant="outlined">
						<Table size="small">
							<TableHead>
								<TableRow><TableCell>Department</TableCell><TableCell align="right">Headcount</TableCell><TableCell align="right">Gross</TableCell><TableCell align="right">Deductions</TableCell><TableCell align="right">Net</TableCell></TableRow>
							</TableHead>
							<TableBody>
								{departments.map((d) => (
									<TableRow key={d.department}>
										<TableCell>{d.department}</TableCell><TableCell align="right">{d.headcount}</TableCell>
										<TableCell align="right">{money(d.gross)}</TableCell><TableCell align="right">{money(d.deductions)}</TableCell>
										<TableCell align="right">{money(d.net)}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</Paper>
				</>
			)}
		</Stack>
	);
}
