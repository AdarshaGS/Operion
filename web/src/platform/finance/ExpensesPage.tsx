import { useCallback, useEffect, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
	copyBudgetFromPrevious,
	createExpense,
	deleteExpense,
	getSummary,
	listBudget,
	listCategories,
	listDueRecurring,
	listExpenses,
	stopRepeating,
	updateExpense,
	upsertBudgetLine,
	type BudgetLineResponse,
	type CategoryResponse,
	type DueRecurringResponse,
	type ExpenseRequest,
	type ExpenseResponse,
	type FinanceSummaryResponse,
} from "../api/finance";
import { StaleVersionAlert } from "../billing/StaleVersionAlert";
import { PlatformPageTitle } from "../layout/PlatformPageTitle";
import { BudgetTab } from "./BudgetTab";
import { CategoriesDialog } from "./CategoriesDialog";
import { ExpenseDialog, type ExpenseFormInitial } from "./ExpenseDialog";
import { CostTypeChip } from "./CostTypeChip";
import { apiFyOf, dateLabel, errorMessage, fyLabel, fyOptions, inr, isStale, PAYMENT_MODE_LABEL } from "./financeUtils";

type DialogState =
	| { kind: "add" }
	| { kind: "edit"; expense: ExpenseResponse }
	| { kind: "record"; draft: DueRecurringResponse }
	| { kind: "delete"; expense: ExpenseResponse }
	| { kind: "categories" }
	| null;

function Stat({ label, value, hint, color }: { label: string; value: string; hint?: string; color?: string }) {
	return (
		<Card variant="outlined" sx={{ flex: 1, minWidth: 150 }}>
			<CardContent sx={{ "&:last-child": { pb: 2 } }}>
				<Typography variant="caption" color="text.secondary">
					{label}
				</Typography>
				<Typography variant="h6" sx={{ color }}>
					{value}
				</Typography>
				{hint && (
					<Typography variant="caption" color="text.secondary">
						{hint}
					</Typography>
				)}
			</CardContent>
		</Card>
	);
}

/** Platform-admin Expenses page: what the company spends, against a yearly budget. Everything is
 * excluding GST except the small "GST paid" figure, which is input credit. */
export function ExpensesPage() {
	const [fy, setFy] = useState(() => apiFyOf(new Date()));
	const [tab, setTab] = useState<"expenses" | "budget">("expenses");
	const [categoryFilter, setCategoryFilter] = useState<number | "">("");
	const [categories, setCategories] = useState<CategoryResponse[]>([]);
	const [expenses, setExpenses] = useState<ExpenseResponse[]>([]);
	const [due, setDue] = useState<DueRecurringResponse[]>([]);
	const [budget, setBudget] = useState<BudgetLineResponse[]>([]);
	const [summary, setSummary] = useState<FinanceSummaryResponse | null>(null);
	const [dialog, setDialog] = useState<DialogState>(null);
	const [error, setError] = useState<string | null>(null);
	const [stale, setStale] = useState(false);

	const handleError = useCallback((err: unknown) => {
		if (isStale(err)) setStale(true);
		else setError(errorMessage(err, "Something went wrong"));
	}, []);

	const reload = useCallback(async () => {
		try {
			const [cats, exp, dueItems, lines, sum] = await Promise.all([
				listCategories(),
				listExpenses(fy, categoryFilter === "" ? undefined : categoryFilter),
				listDueRecurring(),
				listBudget(fy),
				getSummary(fy),
			]);
			setCategories(cats);
			setExpenses(exp);
			setDue(dueItems);
			setBudget(lines);
			setSummary(sum);
		} catch (err) {
			handleError(err);
		}
	}, [fy, categoryFilter, handleError]);

	useEffect(() => {
		void reload();
	}, [reload]);

	/** Runs a change, then reloads. A 409 shows the stale alert instead of an error. */
	async function mutate(action: () => Promise<unknown>) {
		setError(null);
		try {
			await action();
			setDialog(null);
		} catch (err) {
			if (isStale(err)) setDialog(null);
			handleError(err);
		}
		await reload();
	}

	const activeCategories = categories.filter((c) => c.active);
	const dialogCategories = (ownId?: number) => categories.filter((c) => c.active || c.id === ownId);

	function toRequest(e: ExpenseResponse): ExpenseRequest {
		return {
			expenseDate: e.expenseDate,
			categoryId: e.categoryId,
			vendor: e.vendor,
			amountExclGst: e.amountExclGst,
			gstPaid: e.gstPaid,
			paymentMode: e.paymentMode,
			reference: e.reference,
			note: e.note,
			repeatsMonthly: e.repeatsMonthly,
		};
	}

	function formInitial(draft: DueRecurringResponse): ExpenseFormInitial {
		return { ...toRequest(draft), repeatsMonthly: true, seriesId: draft.seriesId ?? draft.id };
	}

	const profit = summary?.profit ?? 0;

	return (
		<Stack spacing={2}>
			<PlatformPageTitle
				title="Expenses"
				subtitle="What the company spends, against the yearly budget. Amounts are excl. GST unless stated."
				actions={
					<Stack direction="row" spacing={1}>
						<TextField select size="small" label="Financial year" value={fy} onChange={(e) => setFy(e.target.value)} sx={{ minWidth: 150 }}>
							{fyOptions().map((o) => (
								<MenuItem key={o} value={o}>
									{fyLabel(o)}
								</MenuItem>
							))}
						</TextField>
						<Button variant="outlined" onClick={() => setDialog({ kind: "categories" })}>
							Manage categories
						</Button>
						<Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ kind: "add" })}>
							Add expense
						</Button>
					</Stack>
				}
			/>
			{stale && (
				<StaleVersionAlert
					onReload={() => {
						setStale(false);
						void reload();
					}}
				/>
			)}
			{error && <Alert severity="error">{error}</Alert>}

			{summary && (
				<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", rowGap: 2 }}>
					<Stat label="Budget (excl. GST)" value={inr(summary.totalBudget)} />
					<Stat label="Spent (excl. GST)" value={inr(summary.totalSpent)} hint={`GST paid (input credit): ${inr(summary.gstPaid)}`} />
					<Stat label="Income (paid invoices, excl. GST)" value={inr(summary.income)} />
					<Stat label="Profit" value={inr(profit)} color={profit < 0 ? "error.main" : "success.main"} />
					<Stat
						label="Cost per student"
						value={summary.costPerStudent === null ? "—" : inr(summary.costPerStudent)}
						hint={`${summary.activeSchools} active schools · ${summary.activeStudents} students`}
					/>
				</Stack>
			)}

			{due.length > 0 && (
				<Card variant="outlined">
					<CardContent>
						<Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
							Due this month
						</Typography>
						<Stack spacing={1}>
							{due.map((item) => (
								<Stack key={item.seriesId ?? item.id} direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap" }}>
									<Typography sx={{ flex: 1, minWidth: 220 }}>
										{item.vendor} · {item.categoryName} · {inr(item.amountExclGst)} excl. GST
									</Typography>
									<Button size="small" variant="contained" onClick={() => setDialog({ kind: "record", draft: { ...item, reference: null } })}>
										Record
									</Button>
									<Button
										size="small"
										onClick={() => void mutate(() => stopRepeating(item.id, item.version))}
									>
										Stop repeating
									</Button>
								</Stack>
							))}
						</Stack>
					</CardContent>
				</Card>
			)}

			<Tabs value={tab} onChange={(_, v) => setTab(v)}>
				<Tab value="expenses" label="Expenses" />
				<Tab value="budget" label="Budget" />
			</Tabs>

			{tab === "expenses" && (
				<Stack spacing={2}>
					<TextField select size="small" label="Category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value === "" ? "" : Number(e.target.value))} sx={{ width: 260 }}>
						<MenuItem value="">All categories</MenuItem>
						{categories.map((c) => (
							<MenuItem key={c.id} value={c.id}>
								{c.name}
							</MenuItem>
						))}
					</TextField>
					<TableContainer component={Paper} variant="outlined">
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Date</TableCell>
									<TableCell>Category</TableCell>
									<TableCell>Vendor</TableCell>
									<TableCell align="right">Amount (excl. GST)</TableCell>
									<TableCell align="right">GST paid</TableCell>
									<TableCell>Paid by</TableCell>
									<TableCell>Reference</TableCell>
									<TableCell />
									<TableCell align="right">Actions</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{expenses.length === 0 && (
									<TableRow>
										<TableCell colSpan={9}>
											<Typography color="text.secondary">No expenses recorded for {fyLabel(fy)} yet.</Typography>
										</TableCell>
									</TableRow>
								)}
								{expenses.map((e) => (
									<TableRow key={e.id}>
										<TableCell sx={{ whiteSpace: "nowrap" }}>{dateLabel(e.expenseDate)}</TableCell>
										<TableCell>
											<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
												<span>{e.categoryName}</span>
												<CostTypeChip costType={e.costType} />
											</Stack>
										</TableCell>
										<TableCell>{e.vendor}</TableCell>
										<TableCell align="right">{inr(e.amountExclGst)}</TableCell>
										<TableCell align="right">{inr(e.gstPaid)}</TableCell>
										<TableCell>{PAYMENT_MODE_LABEL[e.paymentMode]}</TableCell>
										<TableCell>{e.reference ?? "—"}</TableCell>
										<TableCell>
											{e.repeatsMonthly && (
												<Tooltip title="Repeats monthly">
													<EventRepeatIcon fontSize="small" aria-label="Repeats monthly" />
												</Tooltip>
											)}
										</TableCell>
										<TableCell align="right">
											<IconButton size="small" aria-label={`Edit expense ${e.id}`} onClick={() => setDialog({ kind: "edit", expense: e })}>
												<EditIcon fontSize="small" />
											</IconButton>
											<IconButton size="small" aria-label={`Delete expense ${e.id}`} onClick={() => setDialog({ kind: "delete", expense: e })}>
												<DeleteIcon fontSize="small" />
											</IconButton>
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				</Stack>
			)}

			{tab === "budget" && summary && (
				<BudgetTab
					categories={categories}
					lines={budget}
					summary={summary}
					onSave={(categoryId, amount, line) =>
						mutate(() => upsertBudgetLine(fy, categoryId, { amount, notes: line?.notes ?? null, version: line?.version ?? null }))
					}
					onCopy={() => mutate(() => copyBudgetFromPrevious(fy))}
				/>
			)}

			{dialog?.kind === "add" && (
				<ExpenseDialog
					title="Add expense"
					initial={{}}
					categories={activeCategories}
					submitLabel="Add expense"
					onClose={() => setDialog(null)}
					onSubmit={(request) => mutate(() => createExpense(request))}
				/>
			)}
			{dialog?.kind === "record" && (
				<ExpenseDialog
					title="Record this month's expense"
					initial={formInitial(dialog.draft)}
					categories={dialogCategories(dialog.draft.categoryId)}
					submitLabel="Record"
					onClose={() => setDialog(null)}
					onSubmit={(request) => mutate(() => createExpense(request))}
				/>
			)}
			{dialog?.kind === "edit" && (
				<ExpenseDialog
					title="Edit expense"
					initial={dialog.expense}
					categories={dialogCategories(dialog.expense.categoryId)}
					submitLabel="Save"
					onClose={() => setDialog(null)}
					onSubmit={(request) => mutate(() => updateExpense(dialog.expense.id, { ...request, version: dialog.expense.version }))}
				/>
			)}
			{dialog?.kind === "delete" && (
				<Dialog open onClose={() => setDialog(null)}>
					<DialogTitle>Delete this expense?</DialogTitle>
					<DialogContent>
						<Typography>
							{dialog.expense.vendor} · {inr(dialog.expense.amountExclGst)} excl. GST on {dateLabel(dialog.expense.expenseDate)}. This cannot be undone.
						</Typography>
					</DialogContent>
					<DialogActions>
						<Button onClick={() => setDialog(null)}>Cancel</Button>
						<Button color="error" variant="contained" onClick={() => void mutate(() => deleteExpense(dialog.expense.id, dialog.expense.version))}>
							Delete
						</Button>
					</DialogActions>
				</Dialog>
			)}
			{dialog?.kind === "categories" && (
				<CategoriesDialog categories={categories} onChanged={() => void reload()} onError={handleError} onClose={() => setDialog(null)} />
			)}
		</Stack>
	);
}
