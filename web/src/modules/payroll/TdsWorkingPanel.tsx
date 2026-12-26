import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { getTdsWorking, type TdsWorking } from "../../api/payrollTds";
import { money } from "./format";

export const TDS_WORKING_NOTE =
	"Projected from the year's earnings so far plus the current monthly salary for the remaining months. Rates are unverified defaults: confirm with your CA.";

interface TdsWorkingPanelProps {
	projectedAnnualTax: number;
	ytdBefore: number | null;
	/** API path of the working (admin or self-service); when omitted only the summary line is shown. */
	workingPath?: string;
}

/** "Projected annual tax / TDS so far" with an expandable "How was this calculated?" breakdown that loads on first open. */
export function TdsWorkingPanel({ projectedAnnualTax, ytdBefore, workingPath }: TdsWorkingPanelProps) {
	const [open, setOpen] = useState(false);
	const [working, setWorking] = useState<TdsWorking | null>(null);
	const [error, setError] = useState<string | null>(null);

	function toggle() {
		const next = !open;
		setOpen(next);
		if (next && !working && workingPath) {
			getTdsWorking(workingPath)
				.then(setWorking)
				.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the TDS working"));
		}
	}

	const row = (label: string, value: string, bold = false) => (
		<TableRow key={label}>
			<TableCell sx={bold ? { fontWeight: 600 } : undefined}>{label}</TableCell>
			<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", ...(bold ? { fontWeight: 600 } : {}) }}>
				{value}
			</TableCell>
		</TableRow>
	);

	return (
		<Box>
			<Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap" }}>
				<Typography variant="body2" color="text.secondary">
					Projected annual tax {money(projectedAnnualTax)}
					{ytdBefore !== null ? ` · TDS so far this year (before this month) ${money(ytdBefore)}` : ""}
				</Typography>
				{workingPath && (
					<Button className="no-print" size="small" onClick={toggle} aria-expanded={open}>
						How was this calculated?
					</Button>
				)}
			</Stack>
			{open && (
				<Box className="no-print" sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					{!working && !error && <Typography variant="body2">Loading...</Typography>}
					{working && (
						<Stack spacing={1}>
							<Typography variant="caption" color="text.secondary">
								{TDS_WORKING_NOTE}
							</Typography>
							{working.warning && <Alert severity="warning">{working.warning}</Alert>}
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Step ({working.regime === "NEW" ? "new" : "old"} regime)</TableCell>
										<TableCell align="right">Amount</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{row("Taxable earnings paid earlier this year", money(working.ytdTaxable))}
									{row("This month's gross (including arrears)", money(working.currentGross))}
									{row(`Current salary for the ${working.monthsAfterCurrent} remaining month(s)`, money(working.futureGross))}
									{row("Projected income for the year", money(working.projectedIncome), true)}
									{row("Less: standard deduction", money(working.standardDeduction))}
									{working.regime === "OLD" && row("Less: declared deductions", money(working.declaredDeductions))}
									{row("Taxable income", money(working.taxableIncome), true)}
									{working.bands
										.filter((band) => band.incomeInBand > 0)
										.map((band) =>
											row(
												`Slab ${money(band.minIncome)} to ${band.maxIncome === null ? "no limit" : money(band.maxIncome)} at ${band.rate}% on ${money(band.incomeInBand)}`,
												money(band.tax),
											),
										)}
									{row("Tax on slabs", money(working.slabTax))}
									{working.rebate > 0 && row("Less: rebate u/s 87A", money(working.rebate))}
									{row("Add: cess", money(working.cess))}
									{working.noPanRuleApplied && row("No PAN: flat rate applied instead", money(working.annualTax))}
									{row("Annual tax", money(working.annualTax), true)}
									{row("Less: TDS deducted earlier this year", money(working.ytdTds))}
									{row(`Spread over ${working.monthsRemainingIncludingCurrent} month(s) including this one`, money(working.monthlyTds), true)}
									{row("Deducted on this payslip", money(working.deducted), true)}
								</TableBody>
							</Table>
						</Stack>
					)}
				</Box>
			)}
		</Box>
	);
}
