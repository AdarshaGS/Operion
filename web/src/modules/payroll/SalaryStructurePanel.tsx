import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import EditIcon from "@mui/icons-material/Edit";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import {
	createSalaryStructure,
	listSalaryComponents,
	listSalaryStructures,
	type SalaryComponentResponse,
	type SalaryStructureResponse,
} from "../../api/payroll";
import { money, monthLabel, todayIso } from "./format";
import { ComponentValueFields, componentKindText, filledLines, structureFormColumns } from "./StructureFormParts";

/** A staff member's effective-dated compensation (#221). History is insert-only - a raise is a new
 * version, never an edit - so the newest row is what payroll reads for any month on/after its date. */
export function SalaryStructurePanel({ staffProfileId }: { staffProfileId: number }) {
	const [structures, setStructures] = useState<SalaryStructureResponse[]>([]);
	const [components, setComponents] = useState<SalaryComponentResponse[]>([]);
	const [effectiveFrom, setEffectiveFrom] = useState("");
	const [basicAmount, setBasicAmount] = useState("");
	const [values, setValues] = useState<Record<number, string>>({});
	const [payArrears, setPayArrears] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [editing, setEditing] = useState(false);
	const [showHistory, setShowHistory] = useState(false);

	// Arrears only make sense for a revision taking effect in a month before the current one; the server also checks
	// that a finalized payslip exists from that month on.
	const effectiveMonth = effectiveFrom.length >= 7 ? effectiveFrom.slice(0, 7) : "";
	const currentMonth = todayIso().slice(0, 7);
	const arrearsPossible = effectiveMonth !== "" && effectiveMonth < currentMonth;

	function refresh() {
		listSalaryStructures(staffProfileId)
			.then(setStructures)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load salary structures"));
	}

	useEffect(() => {
		refresh();
		listSalaryComponents()
			.then((rows) => setComponents(rows.filter((c) => c.status === "ACTIVE")))
			.catch(() => {});
	}, [staffProfileId]);

	const latest = structures[0];

	function startEditing() {
		// Prefill from the latest version; only effective-from starts empty.
		setEffectiveFrom("");
		setBasicAmount(latest ? String(latest.basicAmount) : "");
		setValues(Object.fromEntries((latest?.lines ?? []).map((line) => [line.componentId, String(line.value)])));
		setPayArrears(false);
		setError(null);
		setEditing(true);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		try {
			await createSalaryStructure(staffProfileId, {
				effectiveFrom,
				basicAmount: Number(basicAmount),
				lines: filledLines(components, values),
				payArrears: arrearsPossible && payArrears,
			});
			setEffectiveFrom("");
			setBasicAmount("");
			setValues({});
			setPayArrears(false);
			setEditing(false);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save salary structure");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Salary structure</Typography>
					<Can anyOf={["PAYROLL_MANAGE"]}>
						{latest && !editing && (
							<Tooltip title="Edit">
								<IconButton aria-label="Edit salary structure" onClick={startEditing} size="small">
									<EditIcon fontSize="small" />
								</IconButton>
							</Tooltip>
						)}
					</Can>
				</Box>
				{error && <Alert severity="error">{error}</Alert>}
				{!latest ? (
					<Alert severity="info">No salary structure yet - this staff member is left out of payroll runs until one is added.</Alert>
				) : (
					<StructureView structure={latest} latest />
				)}
				{structures.length > 1 && (
					<Stack spacing={1}>
						<Stack direction="row">
							<Button size="small" onClick={() => setShowHistory((v) => !v)}>
								{showHistory ? "Hide history" : `Show history (${structures.length - 1} older)`}
							</Button>
						</Stack>
						{showHistory && structures.slice(1).map((structure) => <StructureView key={structure.id} structure={structure} />)}
					</Stack>
				)}
				<Can anyOf={["PAYROLL_MANAGE"]}>
					{(!latest || editing) && (
						<Stack component="form" spacing={2} onSubmit={handleSubmit}>
							<Typography variant="subtitle2">
								{latest ? "New version (must take effect after the latest)" : "Add the first salary structure"}
							</Typography>
							<Box sx={{ ...structureFormColumns, rowGap: 2 }}>
								<TextField
									size="small"
									fullWidth
									type="date"
									label="Effective from"
									value={effectiveFrom}
									onChange={(e) => setEffectiveFrom(e.target.value)}
									required
									helperText={latest ? `After ${latest.effectiveFrom}` : undefined}
									slotProps={{ inputLabel: { shrink: true } }}
								/>
								<TextField
									size="small"
									fullWidth
									type="number"
									label="Basic amount"
									value={basicAmount}
									onChange={(e) => setBasicAmount(e.target.value)}
									required
									slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
								/>
							</Box>
							<ComponentValueFields
								components={components}
								values={values}
								onChange={(id, value) => setValues((prev) => ({ ...prev, [id]: value }))}
							/>
							{arrearsPossible && (
								<FormControlLabel
									control={<Checkbox checked={payArrears} onChange={(e) => setPayArrears(e.target.checked)} />}
									label={`Pay arrears for past months (from ${monthLabel(Number(effectiveMonth.slice(0, 4)), Number(effectiveMonth.slice(5, 7)))})`}
								/>
							)}
							<Stack direction="row" spacing={1}>
								<Button type="submit" variant="contained">
									Save structure
								</Button>
								{latest && (
									<Button onClick={() => setEditing(false)}>Cancel</Button>
								)}
							</Stack>
						</Stack>
					)}
				</Can>
			</Stack>
		</Paper>
	);
}

function monthlyAmount(line: SalaryStructureResponse["lines"][number], basic: number): number {
	return line.calculationBasis === "FLAT" ? line.value : Math.round(basic * line.value) / 100;
}

/** A structure version in full: every line with its type, calculation and monthly amount, then the totals. */
function StructureView({ structure, latest = false }: { structure: SalaryStructureResponse; latest?: boolean }) {
	const rows = structure.lines.map((line) => ({ line, amount: monthlyAmount(line, structure.basicAmount) }));
	const gross = structure.basicAmount + rows.filter((r) => r.line.type === "EARNING").reduce((sum, r) => sum + r.amount, 0);
	const deductions = rows.filter((r) => r.line.type === "DEDUCTION").reduce((sum, r) => sum + r.amount, 0);
	return (
		<Stack spacing={1}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
				<Typography variant="subtitle2">From {structure.effectiveFrom}</Typography>
				{latest && <Chip label="latest" size="small" color="success" />}
				{structure.arrearsFromMonth && (
					<Chip
						label={structure.arrearsSettled ? "arrears paid" : "arrears pending"}
						size="small"
						color={structure.arrearsSettled ? "default" : "warning"}
					/>
				)}
			</Stack>
			<Table size="small">
				<TableHead>
					<TableRow>
						<TableCell>Component</TableCell>
						<TableCell>Type</TableCell>
						<TableCell>Calculation</TableCell>
						<TableCell align="right">Monthly amount</TableCell>
					</TableRow>
				</TableHead>
				<TableBody>
					<TableRow>
						<TableCell>Basic</TableCell>
						<TableCell>Earning</TableCell>
						<TableCell>Fixed monthly amount</TableCell>
						<TableCell align="right">{money(structure.basicAmount)}</TableCell>
					</TableRow>
					{rows.map(({ line, amount }) => (
						<TableRow key={line.componentId}>
							<TableCell>{line.componentName}</TableCell>
							<TableCell>{line.type === "EARNING" ? "Earning" : "Deduction"}</TableCell>
							<TableCell>{line.calculationBasis === "FLAT" ? componentKindText(line).split(", ")[1] : `${line.value}% of basic`}</TableCell>
							<TableCell align="right">{money(amount)}</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
			<Stack direction="row" spacing={3} sx={{ flexWrap: "wrap" }}>
				<Typography variant="body2">Gross earnings: {money(gross)}</Typography>
				<Typography variant="body2">Deductions: {money(deductions)}</Typography>
				<Typography variant="body2" sx={{ fontWeight: 600 }}>
					Net: {money(gross - deductions)}
				</Typography>
			</Stack>
		</Stack>
	);
}
