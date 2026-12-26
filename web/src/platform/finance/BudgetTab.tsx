import { useState } from "react";
import SaveIcon from "@mui/icons-material/Save";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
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
import type { BudgetLineResponse, CategoryResponse, FinanceSummaryResponse } from "../api/finance";
import { CostTypeChip } from "./CostTypeChip";
import { inr } from "./financeUtils";

/** One row per active category: the budget is editable in place (Enter, leaving the box, or the save
 * icon saves it); spent and remaining come from the summary. */
export function BudgetTab({
	categories,
	lines,
	summary,
	onSave,
	onCopy,
}: {
	categories: CategoryResponse[];
	lines: BudgetLineResponse[];
	summary: FinanceSummaryResponse;
	onSave: (categoryId: number, amount: number, line: BudgetLineResponse | undefined) => Promise<void>;
	onCopy: () => Promise<void>;
}) {
	const [edits, setEdits] = useState<Record<number, string>>({});
	const lineOf = (id: number) => lines.find((l) => l.categoryId === id);
	const summaryOf = (id: number) => summary.categories.find((c) => c.categoryId === id);
	const active = categories.filter((c) => c.active).sort((a, b) => a.sortOrder - b.sortOrder);

	async function commit(categoryId: number) {
		const raw = edits[categoryId];
		if (raw === undefined) return;
		const amount = Number(raw);
		const line = lineOf(categoryId);
		if (raw === "" || Number.isNaN(amount) || amount < 0 || amount === (line?.amount ?? 0)) {
			setEdits(({ [categoryId]: _discard, ...rest }) => rest);
			return;
		}
		await onSave(categoryId, amount, line);
		setEdits(({ [categoryId]: _discard, ...rest }) => rest);
	}

	return (
		<Stack spacing={2}>
			<Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
				<Typography variant="body2" color="text.secondary">
					All amounts are excl. GST.
				</Typography>
				<Button variant="outlined" disabled={lines.length > 0} onClick={() => void onCopy()}>
					Copy from last year
				</Button>
			</Stack>
			<TableContainer component={Paper} variant="outlined">
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>Category</TableCell>
							<TableCell>Type</TableCell>
							<TableCell align="right">Budget (excl. GST)</TableCell>
							<TableCell align="right">Spent (excl. GST)</TableCell>
							<TableCell align="right">Remaining</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{active.map((c) => {
							const line = lineOf(c.id);
							const s = summaryOf(c.id);
							const budget = s?.budget ?? line?.amount ?? 0;
							const remaining = s?.remaining ?? budget - (s?.spent ?? 0);
							const dirty = edits[c.id] !== undefined;
							return (
								<TableRow key={c.id}>
									<TableCell>{c.name}</TableCell>
									<TableCell>
										<CostTypeChip costType={c.costType} />
									</TableCell>
									<TableCell align="right">
										<Stack direction="row" spacing={0.5} sx={{ justifyContent: "flex-end", alignItems: "center" }}>
											<TextField
												size="small"
												type="number"
												sx={{ width: 140 }}
												value={edits[c.id] ?? String(line?.amount ?? budget)}
												slotProps={{ htmlInput: { "aria-label": `Budget for ${c.name}`, style: { textAlign: "right" } } }}
												onChange={(e) => setEdits({ ...edits, [c.id]: e.target.value })}
												onBlur={() => void commit(c.id)}
												onKeyDown={(e) => {
													if (e.key === "Enter") void commit(c.id);
												}}
											/>
											<IconButton size="small" aria-label={`Save budget for ${c.name}`} disabled={!dirty} onMouseDown={(e) => e.preventDefault()} onClick={() => void commit(c.id)}>
												<SaveIcon fontSize="small" />
											</IconButton>
										</Stack>
									</TableCell>
									<TableCell align="right">{inr(s?.spent ?? 0)}</TableCell>
									<TableCell align="right" sx={{ color: remaining < 0 ? "error.main" : undefined }}>
										{inr(remaining)}
									</TableCell>
								</TableRow>
							);
						})}
						<TableRow>
							<TableCell sx={{ fontWeight: 700 }}>Total</TableCell>
							<TableCell />
							<TableCell align="right" sx={{ fontWeight: 700 }}>
								{inr(summary.totalBudget)}
							</TableCell>
							<TableCell align="right" sx={{ fontWeight: 700 }}>
								{inr(summary.totalSpent)}
							</TableCell>
							<TableCell align="right" sx={{ fontWeight: 700, color: summary.totalBudget - summary.totalSpent < 0 ? "error.main" : undefined }}>
								{inr(summary.totalBudget - summary.totalSpent)}
							</TableCell>
						</TableRow>
					</TableBody>
				</Table>
			</TableContainer>
		</Stack>
	);
}
