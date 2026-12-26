import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import {
	bulkCreateSalaryStructures,
	listSalaryComponents,
	listStaffForStructures,
	type BulkSalaryStructureResponse,
	type SalaryComponentResponse,
	type StructureStaff,
} from "../../api/payroll";
import { ComponentValueFields, filledLines } from "./StructureFormParts";

const MAX_STAFF = 500;

/**
 * Gives many staff the same new salary structure in one all-or-nothing save. Bulk setup never pays arrears; a revision
 * that should pay arrears is entered per person on their salary structure card.
 */
export function BulkSalaryStructureDialog({
	open,
	onClose,
	preselectedIds = [],
	onDone,
}: {
	open: boolean;
	onClose: () => void;
	preselectedIds?: number[];
	onDone?: () => void;
}) {
	const [staff, setStaff] = useState<StructureStaff[]>([]);
	const [components, setComponents] = useState<SalaryComponentResponse[]>([]);
	const [selected, setSelected] = useState<Set<number>>(new Set());
	const [onlyWithout, setOnlyWithout] = useState(true);
	const [effectiveFrom, setEffectiveFrom] = useState("");
	const [basicAmount, setBasicAmount] = useState("");
	const [values, setValues] = useState<Record<number, string>>({});
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [result, setResult] = useState<BulkSalaryStructureResponse | null>(null);

	useEffect(() => {
		if (!open) return;
		setError(null);
		setResult(null);
		setEffectiveFrom("");
		setBasicAmount("");
		setValues({});
		setSelected(new Set(preselectedIds));
		listStaffForStructures()
			.then(setStaff)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load staff"));
		listSalaryComponents()
			.then((rows) => setComponents(rows.filter((c) => c.status === "ACTIVE")))
			.catch(() => {});
		// preselectedIds is a fresh array each render of the parent; only reopening should reset the selection.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open]);

	const visible = useMemo(() => (onlyWithout ? staff.filter((s) => !s.hasStructure || selected.has(s.staffProfileId)) : staff), [staff, onlyWithout, selected]);
	const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.staffProfileId));
	const names = new Map(staff.map((s) => [s.staffProfileId, s.name]));
	const canSubmit = selected.size > 0 && selected.size <= MAX_STAFF && effectiveFrom !== "" && basicAmount.trim() !== "" && !saving;

	function toggle(id: number) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	function toggleAll() {
		setSelected((prev) => {
			const next = new Set(prev);
			for (const s of visible) {
				if (allVisibleSelected) next.delete(s.staffProfileId);
				else next.add(s.staffProfileId);
			}
			return next;
		});
	}

	async function submit() {
		setSaving(true);
		setError(null);
		try {
			const response = await bulkCreateSalaryStructures({
				staffProfileIds: [...selected],
				effectiveFrom,
				basicAmount: Number(basicAmount),
				lines: filledLines(components, values),
				skipStaffWithStructure: true,
			});
			setResult(response);
			onDone?.();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save salary structures");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
			<DialogTitle>Set up salary structure for multiple staff</DialogTitle>
			<DialogContent>
				{result ? (
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Alert severity="success">
							{result.created} salary structure{result.created === 1 ? "" : "s"} created.
						</Alert>
						{result.skipped.length > 0 && (
							<Alert severity="info">
								{result.skipped.length} left alone:
								<ul>
									{result.skipped.map((skip) => (
										<li key={skip.staffProfileId}>
											{names.get(skip.staffProfileId) ?? `Staff #${skip.staffProfileId}`}: {skip.reason}
										</li>
									))}
								</ul>
							</Alert>
						)}
					</Stack>
				) : (
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <Alert severity="error">{error}</Alert>}
						<Alert severity="info">
							Everyone selected gets the same amounts. Arrears are not paid by this bulk setup; revise a single person to pay arrears.
						</Alert>
						<FormControlLabel
							control={<Checkbox checked={onlyWithout} onChange={(e) => setOnlyWithout(e.target.checked)} />}
							label="Show only staff without a structure"
						/>
						<div style={{ maxHeight: 260, overflow: "auto" }}>
							<Table size="small" stickyHeader>
								<TableHead>
									<TableRow>
										<TableCell padding="checkbox">
											<Checkbox checked={allVisibleSelected} onChange={toggleAll} slotProps={{ input: { "aria-label": "Select all" } }} />
										</TableCell>
										<TableCell>Code</TableCell>
										<TableCell>Name</TableCell>
										<TableCell>Structure</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{visible.map((s) => (
										<TableRow key={s.staffProfileId} hover onClick={() => toggle(s.staffProfileId)} sx={{ cursor: "pointer" }}>
											<TableCell padding="checkbox">
												<Checkbox
													checked={selected.has(s.staffProfileId)}
													onChange={() => toggle(s.staffProfileId)}
													onClick={(e) => e.stopPropagation()}
													slotProps={{ input: { "aria-label": `Select ${s.name}` } }}
												/>
											</TableCell>
											<TableCell>{s.employeeCode}</TableCell>
											<TableCell>{s.name}</TableCell>
											<TableCell>{s.hasStructure ? "Has one (will be skipped)" : "None"}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
						<Typography variant="body2" color={selected.size > MAX_STAFF ? "error" : "text.secondary"}>
							{selected.size} staff selected{selected.size > MAX_STAFF ? ` (at most ${MAX_STAFF} at a time)` : ""}
						</Typography>
						<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 2 }}>
							<TextField
								type="date"
								label="Effective from"
								value={effectiveFrom}
								onChange={(e) => setEffectiveFrom(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true } }}
							/>
							<TextField
								type="number"
								label="Basic amount"
								value={basicAmount}
								onChange={(e) => setBasicAmount(e.target.value)}
								required
								slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
							/>
						</Stack>
						<ComponentValueFields components={components} values={values} onChange={(id, v) => setValues((prev) => ({ ...prev, [id]: v }))} />
					</Stack>
				)}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>{result ? "Close" : "Cancel"}</Button>
				{!result && (
					<Button variant="contained" disabled={!canSubmit} onClick={submit}>
						{`Create for ${selected.size} staff`}
					</Button>
				)}
			</DialogActions>
		</Dialog>
	);
}
