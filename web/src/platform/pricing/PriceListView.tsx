import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type { PriceListResponse } from "../api/priceList";
import { dateLabel, inr } from "../finance/financeUtils";

function Field({ label, value }: { label: string; value: string }) {
	return (
		<Stack sx={{ minWidth: 180 }}>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography sx={{ fontWeight: 600 }}>{value}</Typography>
		</Stack>
	);
}

/** Read-only view of one price list version. */
export function PriceListView({ list }: { list: PriceListResponse }) {
	const sorted = [...list.packs].sort((a, b) => a.sortOrder - b.sortOrder);
	return (
		<Stack spacing={2}>
			<Typography variant="body2" color="text.secondary">
				Version {list.listVersion}, published {dateLabel(list.publishedAt.slice(0, 10))}
				{list.publishedByEmail ? ` by ${list.publishedByEmail}` : ""}.{list.changeNote ? ` Note: ${list.changeNote.replace(/[.\s]+$/, "")}.` : ""} All prices are excl. GST.
			</Typography>
			<Stack direction="row" spacing={3} sx={{ flexWrap: "wrap", rowGap: 2 }}>
				<Field label="Minimum per school (excl. GST)" value={`${inr(list.minimumAnnualAmount)} a year`} />
				<Field label="Setup fee (excl. GST)" value={inr(list.setupFee)} />
				<Field label="Terms per year" value={String(list.termsPerYear)} />
			</Stack>
			<TableContainer component={Paper} variant="outlined">
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Pack</TableCell>
							<TableCell>Includes</TableCell>
							<TableCell align="right">Per student per year (excl. GST)</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{sorted.map((p) => (
							<TableRow key={p.code}>
								<TableCell>
									<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
										<span>{p.name}</span>
										{p.core && <Chip size="small" label="Core" />}
									</Stack>
									{p.description && (
										<Typography variant="caption" color="text.secondary">
											{p.description}
										</Typography>
									)}
								</TableCell>
								<TableCell>{p.modules.map((m) => m.label).join(", ") || "—"}</TableCell>
								<TableCell align="right">{inr(p.pricePerStudentPerYear)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</TableContainer>
			<Stack spacing={0.5}>
				<Typography variant="subtitle2">Volume discounts</Typography>
				{list.discountSlabs.length === 0 ? (
					<Typography variant="body2" color="text.secondary">
						None.
					</Typography>
				) : (
					[...list.discountSlabs]
						.sort((a, b) => a.minStudents - b.minStudents)
						.map((s) => (
							<Typography key={s.minStudents} variant="body2">
								From {s.minStudents.toLocaleString("en-IN")} students: {s.discountPercent}% off the per-student rate
							</Typography>
						))
				)}
			</Stack>
			<Stack spacing={0.5}>
				<Typography variant="subtitle2">Quote terms</Typography>
				<Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
					{list.quoteTerms}
				</Typography>
			</Stack>
		</Stack>
	);
}
