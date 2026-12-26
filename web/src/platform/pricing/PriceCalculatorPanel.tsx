import { useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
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
import { MAX_DISCOUNT, MAX_STUDENTS, MIN_STUDENTS, quote, slabDiscount, type Quote } from "../../pricing/priceQuote";
import type { PriceListResponse } from "../api/priceList";
import { inr } from "../finance/financeUtils";

type Cycle = "YEARLY" | "TERM" | "MONTHLY";

const DEFAULT_GST_PERCENT = 18;

/** Quotes a school's price from the current price list. Calculated here; nothing is saved. */
export function PriceCalculatorPanel({ list }: { list: PriceListResponse | null }) {
	const [students, setStudents] = useState("500");
	const [extra, setExtra] = useState<string[]>([]);
	const [discount, setDiscount] = useState("");
	const [cycle, setCycle] = useState<Cycle>("YEARLY");

	const result = useMemo((): { quote?: Quote; studentsError?: string; discountError?: string } => {
		if (!list) return {};
		const n = Number(students);
		const d = discount.trim() === "" ? undefined : Number(discount);
		try {
			return { quote: quote(list, extra, n, d) };
		} catch (err) {
			const msg = err instanceof RangeError ? err.message : "Check the values entered.";
			return msg.startsWith("Discount") ? { discountError: msg } : { studentsError: msg };
		}
	}, [list, extra, students, discount]);

	if (!list) {
		return <Alert severity="info">No price list is published yet. Publish one in the Price list tab to use the calculator.</Alert>;
	}

	const n = Number(students);
	const slab = Number.isInteger(n) && n >= MIN_STUDENTS && n <= MAX_STUDENTS ? slabDiscount(list, n) : 0;
	const gstPercent = (list as { gstRatePercent?: number }).gstRatePercent ?? DEFAULT_GST_PERCENT;
	const periods = cycle === "YEARLY" ? 1 : cycle === "TERM" ? Math.max(1, list.termsPerYear) : 12;
	const periodLabel = cycle === "YEARLY" ? "year" : cycle === "TERM" ? "term" : "month";
	const q = result.quote;
	const perPeriod = q ? Math.round((q.yearlyValue / periods) * 100) / 100 : 0;
	const inexact = q ? Math.round(perPeriod * periods * 100) !== Math.round(q.yearlyValue * 100) : false;
	const gst = q ? Math.round((q.yearlyValue + q.setupFee) * gstPercent) / 100 : 0;
	const firstYearTotal = q ? q.yearlyValue + q.setupFee + gst : 0;
	const packs = [...list.packs].sort((a, b) => a.sortOrder - b.sortOrder);

	function togglePack(code: string, checked: boolean) {
		setExtra((prev) => (checked ? [...prev, code] : prev.filter((c) => c !== code)));
	}

	return (
		<Stack spacing={2}>
			<Typography variant="body2" color="text.secondary">
				Works out what a school would pay from the current price list. Nothing is saved.
			</Typography>
			<Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
				<TextField
					size="small"
					type="number"
					label="Number of students"
					value={students}
					onChange={(e) => setStudents(e.target.value)}
					error={Boolean(result.studentsError)}
					helperText={result.studentsError}
					sx={{ width: 200 }}
				/>
				<TextField
					size="small"
					type="number"
					label="Discount %"
					value={discount}
					onChange={(e) => setDiscount(e.target.value)}
					error={Boolean(result.discountError)}
					helperText={result.discountError ?? (discount.trim() === "" ? `Slab discount applied: ${slab}%` : `Override (max ${MAX_DISCOUNT}%)`)}
					sx={{ width: 220 }}
				/>
				<TextField size="small" select label="Billing cycle" value={cycle} onChange={(e) => setCycle(e.target.value as Cycle)} sx={{ width: 180 }}>
					<MenuItem value="YEARLY">Yearly</MenuItem>
					<MenuItem value="TERM">Per term</MenuItem>
					<MenuItem value="MONTHLY">Monthly</MenuItem>
				</TextField>
			</Stack>
			<Stack direction="row" sx={{ flexWrap: "wrap", columnGap: 2 }}>
				{packs.map((p) => (
					<FormControlLabel
						key={p.code}
						label={`${p.name} (${inr(p.pricePerStudentPerYear)}/student/year)`}
						control={
							<Checkbox
								checked={p.core || extra.includes(p.code)}
								disabled={p.core}
								onChange={(e) => togglePack(p.code, e.target.checked)}
							/>
						}
					/>
				))}
			</Stack>
			{q && (
				<TableContainer component={Paper} variant="outlined">
					<Table size="small" data-testid="quote-table">
						<TableHead>
							<TableRow>
								<TableCell>Item</TableCell>
								<TableCell align="right">List price / student</TableCell>
								<TableCell align="right">Agreed price / student</TableCell>
								<TableCell align="right">Annual amount</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{q.packs.map((p) => (
								<TableRow key={p.code}>
									<TableCell>{p.name}</TableCell>
									<TableCell align="right">{inr(p.listPrice)}</TableCell>
									<TableCell align="right">{inr(p.agreedPrice)}</TableCell>
									<TableCell align="right">{inr(p.annualAmount)}</TableCell>
								</TableRow>
							))}
							<SummaryRow label="Discount" value={`${q.discountPercent}%`} />
							<SummaryRow label="Packs total" value={inr(q.packsAnnual)} />
							{q.minimumTopUp > 0 && <SummaryRow label={`Minimum top-up (minimum ${inr(q.minimumAnnual)} a year)`} value={inr(q.minimumTopUp)} />}
							<SummaryRow label="Yearly value (excl. GST)" value={inr(q.yearlyValue)} bold />
							<SummaryRow
								label={`Per ${periodLabel} (excl. GST)${inexact ? " — last period adjusts for rounding" : ""}`}
								value={inr(perPeriod)}
							/>
							<SummaryRow label="Setup fee (one-time)" value={inr(q.setupFee)} />
							<SummaryRow label={`GST ${gstPercent}% on first-year total`} value={inr(gst)} />
							<SummaryRow label="First year total incl. GST" value={inr(firstYearTotal)} bold />
						</TableBody>
					</Table>
				</TableContainer>
			)}
			<Typography variant="caption" color="text.secondary">
				Price list v{list.listVersion}
			</Typography>
		</Stack>
	);
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
	const sx = bold ? { fontWeight: 600 } : undefined;
	return (
		<TableRow>
			<TableCell colSpan={3} sx={sx}>
				{label}
			</TableCell>
			<TableCell align="right" sx={sx}>
				{value}
			</TableCell>
		</TableRow>
	);
}
