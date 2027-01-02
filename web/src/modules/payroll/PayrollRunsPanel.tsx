import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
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
import Typography from "@mui/material/Typography";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { generatePayrollRun, listPayrollRuns, previewPayrollRun, type PayrollRunResponse, type RunPreviewResponse } from "../../api/payroll";
import type { BulkSalaryStructureState } from "./BulkSalaryStructurePage";
import { PayrollMenu } from "./PayrollMenu";
import { SkippedStaffList } from "./SkippedStaffList";
import { money, monthLabel, runStatusColor } from "./format";

export function PayrollRunsPanel() {
	const navigate = useNavigate();
	const now = new Date();
	const [runs, setRuns] = useState<PayrollRunResponse[]>([]);
	const [year, setYear] = useState(String(now.getFullYear()));
	const [month, setMonth] = useState(String(now.getMonth() + 1));
	const [error, setError] = useState<string | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [preview, setPreview] = useState<RunPreviewResponse | null>(null);
	const [showSkipped, setShowSkipped] = useState(false);

	useEffect(() => {
		listPayrollRuns()
			.then((list) => {
				setRuns(list);
				setLoaded(true);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load payroll runs"));
	}, []);

	// Before generating: who the run would cover and who it would leave out. Needs PAYROLL_MANAGE, so a failure just hides it.
	useEffect(() => {
		const y = Number(year);
		const m = Number(month);
		if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12)) {
			setPreview(null);
			return;
		}
		let cancelled = false;
		previewPayrollRun(y, m)
			.then((p) => {
				if (!cancelled) setPreview(p);
			})
			.catch(() => {
				if (!cancelled) setPreview(null);
			});
		return () => {
			cancelled = true;
		};
	}, [year, month]);

	const noStructure = preview?.skippedStaff.filter((s) => s.reason === "NO_SALARY_STRUCTURE") ?? [];
	const noLeavingDate = preview?.skippedStaff.filter((s) => s.reason === "LEFT_WITHOUT_DATE") ?? [];

	function openBulkSetup() {
		const state: BulkSalaryStructureState = { preselectedIds: noStructure.map((s) => s.staffProfileId) };
		navigate("/payroll/salary-setup", { state });
	}

	async function handleGenerate(event: FormEvent) {
		event.preventDefault();
		if (submitting) return;
		setSubmitting(true);
		setError(null);
		try {
			const run = await generatePayrollRun(Number(year), Number(month));
			navigate(`/payroll/runs/${run.id}`);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to generate payroll run");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1.5 }}>
					<Typography variant="h6" sx={{ flexGrow: 1 }}>
						Payroll runs
					</Typography>
					<Can anyOf={["PAYROLL_MANAGE"]}>
						<Stack component="form" direction="row" onSubmit={handleGenerate} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1.5 }}>
							<TextField select size="small" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ minWidth: 140 }}>
								{Array.from({ length: 12 }, (_, i) => (
									<MenuItem key={i + 1} value={String(i + 1)}>
										{monthLabel(2000, i + 1).replace(" 2000", "")}
									</MenuItem>
								))}
							</TextField>
							<TextField size="small" label="Year" type="number" value={year} onChange={(e) => setYear(e.target.value)} sx={{ width: 100 }} />
							<Button type="submit" variant="contained" disabled={submitting}>
								Generate run
							</Button>
						</Stack>
					</Can>
					<PayrollMenu onBulkSetup={openBulkSetup} />
				</Stack>
				{error && <Alert severity="error">{error}</Alert>}
				{preview && (
					<Can anyOf={["PAYROLL_MANAGE"]}>
						{preview.skippedStaff.length === 0 ? (
							<Alert severity="info">{preview.includedCount} staff will be included.</Alert>
						) : (
							<Alert
								severity="warning"
								action={
									<Stack direction="row" spacing={1}>
										<Button size="small" onClick={() => setShowSkipped((v) => !v)}>
											{showSkipped ? "Hide list" : "Show list"}
										</Button>
										{noStructure.length > 0 && (
											<Button size="small" onClick={openBulkSetup}>
												Set up salary structures
											</Button>
										)}
									</Stack>
								}
							>
								{preview.includedCount} staff will be included.
								{noStructure.length > 0 && ` ${noStructure.length} staff have no salary structure and will be left out.`}
								{noLeavingDate.length > 0 && ` ${noLeavingDate.length} staff who left have no leaving date and will be left out.`}
								{showSkipped && <SkippedStaffList staff={preview.skippedStaff} />}
							</Alert>
						)}
					</Can>
				)}
				{!loaded ? null : runs.length === 0 ? (
					<Alert severity="info">
						No payroll runs yet. A run covers every active staff member with a salary structure in force for the month.
					</Alert>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Period</TableCell>
								<TableCell>Status</TableCell>
								<TableCell align="right">Payslips</TableCell>
								<TableCell align="right">Teachers net</TableCell>
								<TableCell align="right">Other staff net</TableCell>
								<TableCell align="right">Total net</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{runs.map((run) => (
								<TableRow key={run.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/payroll/runs/${run.id}`)}>
									<TableCell>
										{monthLabel(run.payYear, run.payMonth)}
										{run.supersedesRunId && <Chip label="correction" size="small" sx={{ ml: 1 }} />}
									</TableCell>
									<TableCell>
										<Chip label={run.status} size="small" color={runStatusColor(run.status)} />
									</TableCell>
									<TableCell align="right">{run.payslipCount}</TableCell>
									<TableCell align="right">{money(run.teacherTotals.net)}</TableCell>
									<TableCell align="right">{money(run.staffTotals.net)}</TableCell>
									<TableCell align="right">{money(run.teacherTotals.net + run.staffTotals.net)}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Stack>
		</Paper>
	);
}
