import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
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
import { getSummary, type FinanceSummaryResponse } from "../api/finance";
import type { PriceListResponse } from "../api/priceList";
import { apiFyOf, errorMessage, fyLabel, fyOptions, inr } from "../finance/financeUtils";
import { budgetsFromSummary, costCheck, validateCostInput } from "./costCheck";

/** Checks whether the all-packs price covers the yearly budget at different numbers of schools.
 * Calculated here from the finance summary; nothing is saved. */
export function CostCheckPanel({ list }: { list: PriceListResponse }) {
	const [fy, setFy] = useState(() => apiFyOf(new Date()));
	const [summary, setSummary] = useState<FinanceSummaryResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [k0, setK0] = useState("3");
	const [students, setStudents] = useState("500");
	const [margin, setMargin] = useState("30");

	useEffect(() => {
		let cancelled = false;
		setSummary(null);
		setError(null);
		getSummary(fy)
			.then((s) => !cancelled && setSummary(s))
			.catch((err) => !cancelled && setError(errorMessage(err, "Could not load the budget.")));
		return () => {
			cancelled = true;
		};
	}, [fy]);

	const input = { k0: Number(k0), students: Number(students), marginPercent: Number(margin) };
	const inputError = validateCostInput(input);
	const rows = useMemo(
		() => (summary && !inputError ? costCheck({ ...budgetsFromSummary(summary), ...input }, list) : []),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[summary, list, k0, students, margin, inputError],
	);
	const expected = rows.find((r) => r.isExpected);

	return (
		<Stack spacing={2}>
			<Typography variant="body2" color="text.secondary">
				Uses the yearly budget from Expenses. Shared fixed costs are split across schools; per-school and per-student budgets are scaled from the number of schools they were planned for. All prices are excl. GST.
			</Typography>
			<Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
				<TextField select size="small" label="Financial year" value={fy} onChange={(e) => setFy(e.target.value)} sx={{ minWidth: 150 }}>
					{fyOptions().map((o) => (
						<MenuItem key={o} value={o}>
							{fyLabel(o)}
						</MenuItem>
					))}
				</TextField>
				<TextField size="small" type="number" label="Expected schools" value={k0} onChange={(e) => setK0(e.target.value)} sx={{ width: 150 }} />
				<TextField size="small" type="number" label="Students per school" value={students} onChange={(e) => setStudents(e.target.value)} sx={{ width: 170 }} />
				<TextField size="small" type="number" label="Margin wanted (%)" value={margin} onChange={(e) => setMargin(e.target.value)} sx={{ width: 160 }} />
			</Stack>
			{error && <Alert severity="error">{error}</Alert>}
			{inputError && <Alert severity="warning">{inputError}</Alert>}
			{expected?.belowTarget && (
				<Alert severity="warning">
					At {expected.schools} schools the all-packs price ({inr(expected.allPacksPrice)} per student) is below the {inr(expected.targetPerStudent)} needed for a {margin}% margin.
				</Alert>
			)}
			{rows.length > 0 && (
				<TableContainer component={Paper} variant="outlined">
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Schools</TableCell>
								<TableCell align="right">Cost per student</TableCell>
								<TableCell align="right">Target per student</TableCell>
								<TableCell align="right">All-packs price (excl. GST)</TableCell>
								<TableCell align="right">Margin at that price</TableCell>
								<TableCell align="right">Yearly revenue per school (excl. GST)</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{rows.map((r) => (
								<TableRow key={r.schools} data-testid={`cost-row-${r.schools}`} data-below-target={r.belowTarget}>
									<TableCell>
										{r.schools}
										{r.isExpected ? " (expected)" : ""}
									</TableCell>
									<TableCell align="right">{inr(r.costPerStudent)}</TableCell>
									<TableCell align="right">{inr(r.targetPerStudent)}</TableCell>
									<TableCell align="right">{inr(r.allPacksPrice)}</TableCell>
									<TableCell align="right" sx={{ fontWeight: 600, color: !Number.isFinite(r.marginAtPrice) ? undefined : r.marginAtPrice < 0 ? "error.main" : r.belowTarget ? "warning.main" : "success.main" }}>{Number.isFinite(r.marginAtPrice) ? `${r.marginAtPrice.toFixed(1)}%` : "—"}</TableCell>
									<TableCell align="right">{inr(r.yearlyRevenuePerSchool)}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			)}
		</Stack>
	);
}
