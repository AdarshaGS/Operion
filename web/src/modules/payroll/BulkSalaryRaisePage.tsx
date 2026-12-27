import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { bulkRaiseSalaries, listSalaryRaiseCandidates, type SalaryRaiseCandidate } from "../../api/payroll";
import { useCan } from "../../auth/useCan";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { formatDate } from "../performance/reviewFormat";
import { money, todayIso } from "./format";
import { PayrollPageHeader } from "./PayrollPageHeader";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { RaiseConfirmDialog } from "./RaiseConfirmDialog";
import { MAX_RAISE_ROWS, RAISE_DONE, applyIncrease, arrearsPossible, parseBasic, percentIncrease, rowProblem, totalIncrease, type IncreaseMode } from "./raiseMath";

const ALL = "";
const selectable = (c: SalaryRaiseCandidate) => !c.blockedReason && c.currentBasic !== null;

/** Raises the basic salary of many staff in one confirmed, all-or-nothing save, not tied to an appraisal. */
export function BulkSalaryRaisePage() {
	const canManage = useCan("PAYROLL_MANAGE");
	const campusId = useSelectedCampusId();
	const [staff, setStaff] = useState<SalaryRaiseCandidate[] | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [designation, setDesignation] = useState(ALL);
	const [ticked, setTicked] = useState<Set<number>>(() => new Set());
	const [text, setText] = useState<Record<number, string>>({});
	const [mode, setMode] = useState<IncreaseMode>("percent");
	const [common, setCommon] = useState("");
	const [effectiveFrom, setEffectiveFrom] = useState("");
	const [payArrears, setPayArrears] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const successStamp = useSuccessStamp();
	const submitting = useRef(false);
	const request = useRef(0);

	const load = useCallback((clear: boolean) => {
		const mine = ++request.current;
		if (clear) setStaff(null);
		setLoadError(null);
		return listSalaryRaiseCandidates(campusId)
			.then((rows) => {
				if (mine !== request.current) return;
				setStaff(rows);
				setTicked(new Set());
				setText({});
				setDesignation(ALL);
			})
			.catch((err) => {
				if (mine === request.current) setLoadError(err instanceof ApiError ? err.message : "Failed to load staff");
			});
	}, [campusId]);

	/** The load for the campus selected now, so a save that ends after a campus change does not bring the old list back. */
	const latestLoad = useRef(load);

	// A different campus is a different list: ticks and typed values are dropped with it.
	useEffect(() => {
		latestLoad.current = load;
		setConfirming(false);
		if (!canManage) return;
		void load(true);
	}, [canManage, load]);

	const designations = useMemo(() => [...new Set((staff ?? []).map((s) => s.designation).filter((d): d is string => !!d))].sort((a, b) => a.localeCompare(b)), [staff]);
	const visible = useMemo(() => (staff ?? []).filter((s) => designation === ALL || s.designation === designation), [staff, designation]);
	const visibleSelectable = visible.filter(selectable);
	const chosen = visibleSelectable.filter((s) => ticked.has(s.staffProfileId));
	const allTicked = visibleSelectable.length > 0 && visibleSelectable.every((s) => ticked.has(s.staffProfileId));
	const canPayArrears = arrearsPossible(effectiveFrom, todayIso());
	const overLimit = chosen.length > MAX_RAISE_ROWS;

	const problems = new Map<number, string>();
	for (const s of chosen) {
		const p = rowProblem({ newText: text[s.staffProfileId] ?? "", currentBasic: s.currentBasic as number, effectiveFrom, currentEffectiveFrom: s.currentEffectiveFrom });
		if (p) problems.set(s.staffProfileId, p);
	}
	const total = totalIncrease(chosen.filter((s) => !problems.has(s.staffProfileId)).map((s) => ({ currentBasic: s.currentBasic as number, newBasic: parseBasic(text[s.staffProfileId] ?? "") })));
	const canReview = chosen.length > 0 && !overLimit && problems.size === 0 && effectiveFrom !== "" && !saving;

	/** A value that is not a plain number would only empty the ticked rows. */
	const commonIsValid = applyIncrease(0, mode, common) !== "";

	/** Everything set in the Filters popover, so the icon's count shows it while the popover is closed. */
	const activeFilters: ActiveFilter[] = [
		...(designation !== ALL ? [{ key: "designation", label: `Designation: ${designation}`, onDelete: () => changeDesignation(ALL) }] : []),
		...(effectiveFrom !== "" ? [{ key: "effectiveFrom", label: `Effective from: ${effectiveFrom}`, onDelete: () => setEffectiveFrom("") }] : []),
		...(common.trim() !== "" ? [{ key: "increase", label: `Increase by: ${common}`, onDelete: () => setCommon("") }] : []),
	];

	function fillIfEmpty(next: Record<number, string>, s: SalaryRaiseCandidate) {
		if ((next[s.staffProfileId] ?? "") === "" && common.trim() !== "") {
			next[s.staffProfileId] = applyIncrease(s.currentBasic as number, mode, common);
		}
	}

	function toggle(s: SalaryRaiseCandidate) {
		const on = !ticked.has(s.staffProfileId);
		setTicked((prev) => {
			const next = new Set(prev);
			if (on) next.add(s.staffProfileId);
			else next.delete(s.staffProfileId);
			return next;
		});
		if (on) setText((prev) => { const next = { ...prev }; fillIfEmpty(next, s); return next; });
	}

	function toggleAll() {
		setTicked((prev) => {
			const next = new Set(prev);
			for (const s of visibleSelectable) {
				if (allTicked) next.delete(s.staffProfileId);
				else next.add(s.staffProfileId);
			}
			return next;
		});
		if (!allTicked) setText((prev) => { const next = { ...prev }; visibleSelectable.forEach((s) => fillIfEmpty(next, s)); return next; });
	}

	/** Changing the filter drops ticks of people who are no longer listed, so nothing hidden is sent. */
	function changeDesignation(value: string) {
		setDesignation(value);
		setTicked((prev) => new Set([...prev].filter((id) => (staff ?? []).some((s) => s.staffProfileId === id && (value === ALL || s.designation === value)))));
	}

	/** Overwrites the ticked rows only; unticked rows keep whatever they hold. */
	function applyCommon() {
		setText((prev) => {
			const next = { ...prev };
			for (const s of chosen) next[s.staffProfileId] = applyIncrease(s.currentBasic as number, mode, common);
			return next;
		});
	}

	function confirm() {
		if (submitting.current) return;
		submitting.current = true;
		setSaving(true);
		setError(null);
		bulkRaiseSalaries({
			effectiveFrom,
			payArrears: canPayArrears && payArrears,
			raises: chosen.map((s) => ({ staffProfileId: s.staffProfileId, currentBasic: s.currentBasic as number, newBasic: parseBasic(text[s.staffProfileId] ?? "") })),
		})
			.then(() => {
				setConfirming(false);
				successStamp.show(RAISE_DONE);
				return latestLoad.current(false);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "The raises could not be saved"))
			.finally(() => {
				submitting.current = false;
				setSaving(false);
			});
	}

	return (
		<Paper sx={{ p: { xs: 2, sm: 3 } }}>
			<Stack spacing={2}>
				<PayrollPageHeader title="Raise salaries">
					{canManage && !loadError && staff !== null && (
						<CompactFilterBar iconOnly activeFilters={activeFilters}>
							<TextField select size="small" label="Designation" value={designation} onChange={(e) => changeDesignation(e.target.value)}
								slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
								<MenuItem value={ALL}>All designations</MenuItem>
								{designations.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
							</TextField>
							<TextField size="small" label="Effective from" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
							<TextField select size="small" label="Increase by" value={mode} onChange={(e) => setMode(e.target.value as IncreaseMode)}>
								<MenuItem value="percent">Percent (%)</MenuItem>
								<MenuItem value="amount">Amount (₹)</MenuItem>
							</TextField>
							<TextField size="small" label={mode === "percent" ? "Percent" : "Amount"} type="number" value={common} onChange={(e) => setCommon(e.target.value)}
								slotProps={{ htmlInput: { min: 0, step: "any" } }} />
							{canPayArrears && <FormControlLabel control={<Switch checked={payArrears} onChange={(e) => setPayArrears(e.target.checked)} />} label="Pay arrears" />}
							<Button variant="outlined" onClick={applyCommon} disabled={!commonIsValid || chosen.length === 0} sx={{ gridColumn: "1 / -1" }}>Apply to ticked</Button>
						</CompactFilterBar>
					)}
				</PayrollPageHeader>
				{!canManage ? (
					<Alert severity="info">You don't have permission to raise salaries.</Alert>
				) : (
					<>
						{error && !confirming && <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>{error}</Alert>}
						{loadError ? (
							<Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load(true)}>Retry</Button>}>{loadError}</Alert>
						) : staff === null ? (
							<Skeleton variant="rounded" height={240} aria-label="Loading staff" />
						) : (
							<>
								{visible.length === 0 ? (
									<Typography variant="body2" color="text.secondary">No staff to show.</Typography>
								) : (
									<TableContainer sx={{ maxHeight: "50vh", overflow: "auto" }}>
										<Table size="small" stickyHeader aria-label="Staff to raise">
											<TableHead>
												<TableRow>
													<TableCell padding="checkbox">
														<Checkbox checked={allTicked} disabled={visibleSelectable.length === 0} onChange={toggleAll} slotProps={{ input: { "aria-label": "Select all" } }} />
													</TableCell>
													<TableCell>Staff</TableCell>
													<TableCell align="right">Current basic</TableCell>
													<TableCell sx={{ minWidth: 160 }}>New basic</TableCell>
													<TableCell align="right">Increase</TableCell>
												</TableRow>
											</TableHead>
											<TableBody>
												{visible.map((s) => {
													const can = selectable(s);
													const on = can && ticked.has(s.staffProfileId);
													const problem = on ? problems.get(s.staffProfileId) ?? null : null;
													const value = text[s.staffProfileId] ?? "";
													const newBasic = parseBasic(value);
													const increase = on && problem === null && Number.isFinite(newBasic) ? percentIncrease(s.currentBasic as number, newBasic) : null;
													return (
														<TableRow key={s.staffProfileId} hover selected={on}>
															<TableCell padding="checkbox">
																<Checkbox checked={on} disabled={!can} onChange={() => toggle(s)} slotProps={{ input: { "aria-label": `Select ${s.name}` } }} />
															</TableCell>
															<TableCell>
																<Typography variant="body2" sx={{ fontWeight: 600 }}>{s.name}</Typography>
																<Typography variant="caption" color="text.secondary">{[s.employeeCode ?? "No staff ID", s.designation].filter(Boolean).join(" · ")}</Typography>
															</TableCell>
															<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
																{s.currentBasic === null ? "—" : money(s.currentBasic)}
																{s.currentEffectiveFrom && <Typography variant="caption" color="text.secondary" component="div">from {formatDate(s.currentEffectiveFrom)}</Typography>}
															</TableCell>
															<TableCell>
																{s.blockedReason ? (
																	<Typography variant="body2" color="text.secondary">{s.blockedReason}</Typography>
																) : (
																	<TextField size="small" type="number" value={value} disabled={!on} onChange={(e) => setText((prev) => ({ ...prev, [s.staffProfileId]: e.target.value }))}
																		slotProps={{ htmlInput: { min: 0, step: "0.01", "aria-label": `New basic for ${s.name}` } }}
																		error={problem !== null} helperText={problem ?? undefined} />
																)}
															</TableCell>
															<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{increase === null ? "" : `${increase}%`}</TableCell>
														</TableRow>
													);
												})}
											</TableBody>
										</Table>
									</TableContainer>
								)}
								<Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", flexWrap: "wrap", rowGap: 0.5 }}>
									<Typography variant="body2" color={overLimit ? "error" : "text.secondary"}>
										{chosen.length} selected{overLimit ? ` (at most ${MAX_RAISE_ROWS} at a time)` : ""}
									</Typography>
									<Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>Total monthly increase {money(total)}</Typography>
								</Stack>
								<Stack direction="row" spacing={2} sx={{ justifyContent: "flex-end", alignItems: "center" }}>
									{chosen.length > 0 && effectiveFrom === "" && (
										<Typography variant="body2" color="text.secondary">Set the effective from date in Filters to continue.</Typography>
									)}
									<Button variant="contained" disabled={!canReview} onClick={() => { setError(null); setConfirming(true); }}>Review raise</Button>
								</Stack>
							</>
						)}
					</>
				)}
			</Stack>
			{confirming && (
				<RaiseConfirmDialog people={chosen.length} effectiveFrom={formatDate(effectiveFrom)} totalIncrease={total} payArrears={canPayArrears && payArrears}
					saving={saving} error={error} onCancel={() => setConfirming(false)} onConfirm={confirm} />
			)}
		</Paper>
	);
}
