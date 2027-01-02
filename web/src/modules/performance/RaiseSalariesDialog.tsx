import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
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
import { applyAppraisalRaises, listAppraisalRaiseCandidates, type RaiseCandidate, type RaiseCandidates } from "../../api/performance";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { money, todayIso } from "../payroll/format";
import { RaiseConfirmDialog } from "../payroll/RaiseConfirmDialog";
import {
	MAX_RAISE_ROWS, RAISE_DONE, applyIncrease, arrearsPossible, parseBasic, percentIncrease, reasonProblem, rowProblem, totalIncrease, type IncreaseMode,
} from "../payroll/raiseMath";
import { formatDate } from "./reviewFormat";

export interface RaiseSalariesDialogProps {
	cycleId: number;
	onClose: () => void;
	/** Called after a raise was saved, so the page can reload its overview. */
	onRaised: () => void;
}

const selectable = (c: RaiseCandidate) => !c.blockedReason && !c.applied && c.currentBasic !== null;

function prefillText(c: RaiseCandidate): string {
	return c.raisePercent === null || c.currentBasic === null ? "" : applyIncrease(c.currentBasic, "percent", String(c.raisePercent));
}

/** The shared raise % of the people ticked at the start, when every one of them has the same; otherwise nothing is invented. */
function sharedPercent(rows: RaiseCandidate[]): string {
	const values = new Set(rows.map((c) => c.raisePercent));
	const [only] = [...values];
	return values.size === 1 && only !== null && only !== undefined ? String(only) : "";
}

/** Raises salaries of a closed cycle's eligible people in one confirmed, all-or-nothing save. */
export function RaiseSalariesDialog({ cycleId, onClose, onRaised }: RaiseSalariesDialogProps) {
	const campusId = useSelectedCampusId();
	const [data, setData] = useState<RaiseCandidates | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [ticked, setTicked] = useState<Set<number>>(() => new Set());
	const [text, setText] = useState<Record<number, string>>({});
	const [added, setAdded] = useState<number[]>([]);
	const [reasons, setReasons] = useState<Record<number, string>>({});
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
		if (clear) setData(null);
		setLoadError(null);
		return listAppraisalRaiseCandidates(cycleId, campusId)
			.then((result) => {
				if (mine !== request.current) return;
				const start = result.candidates.filter((c) => c.eligible === true && selectable(c)).slice(0, MAX_RAISE_ROWS);
				setData(result);
				setTicked(new Set(start.map((c) => c.personId)));
				setText(Object.fromEntries(result.candidates.map((c) => [c.personId, prefillText(c)])));
				setAdded([]);
				setReasons({});
				setCommon(sharedPercent(start));
				setMode("percent");
			})
			.catch((err) => {
				if (mine === request.current) setLoadError(err instanceof ApiError ? err.message : "The raise list could not be loaded");
			});
	}, [cycleId, campusId]);

	/** The load for the campus selected now, so a save that ends after a campus change does not bring the old list back. */
	const latestLoad = useRef(load);

	// A different campus is a different list: ticks and typed values are dropped with it.
	useEffect(() => {
		latestLoad.current = load;
		setConfirming(false);
		void load(true);
	}, [load]);

	const rows = useMemo(
		() => (data?.candidates ?? []).filter((c) => c.eligible === true || c.applied !== null || added.includes(c.personId)),
		[data, added],
	);
	const notEligibleOptions = useMemo(
		() => (data?.candidates ?? []).filter((c) => c.eligible !== true && selectable(c) && !added.includes(c.personId)),
		[data, added],
	);
	const selectableRows = rows.filter(selectable);
	const chosen = selectableRows.filter((c) => ticked.has(c.personId));
	const canPayArrears = arrearsPossible(effectiveFrom, todayIso());

	const problems = new Map<number, string>();
	let reasonsMissing = false;
	for (const c of chosen) {
		const own = rowProblem({ newText: text[c.personId] ?? "", currentBasic: c.currentBasic as number, effectiveFrom, currentEffectiveFrom: c.currentEffectiveFrom });
		if (own) problems.set(c.personId, own);
		if (c.eligible !== true && reasonProblem(reasons[c.personId] ?? "") !== null) reasonsMissing = true;
	}
	const total = totalIncrease(chosen.filter((c) => !problems.has(c.personId)).map((c) => ({ currentBasic: c.currentBasic as number, newBasic: parseBasic(text[c.personId] ?? "") })));
	const overLimit = chosen.length > MAX_RAISE_ROWS;
	const canReview = chosen.length > 0 && !overLimit && problems.size === 0 && !reasonsMissing && effectiveFrom !== "" && !saving;

	/** A value that is not a plain number would only empty the ticked rows. */
	const commonIsValid = applyIncrease(0, mode, common) !== "";

	function fillIfEmpty(next: Record<number, string>, c: RaiseCandidate) {
		if ((next[c.personId] ?? "") === "" && common.trim() !== "") {
			next[c.personId] = applyIncrease(c.currentBasic as number, mode, common);
		}
	}

	function toggle(c: RaiseCandidate) {
		const on = !ticked.has(c.personId);
		setTicked((prev) => {
			const next = new Set(prev);
			if (on) next.add(c.personId);
			else next.delete(c.personId);
			return next;
		});
		if (on) setText((prev) => { const next = { ...prev }; fillIfEmpty(next, c); return next; });
	}

	const allTicked = selectableRows.length > 0 && selectableRows.every((c) => ticked.has(c.personId));
	function toggleAll() {
		setTicked(allTicked ? new Set() : new Set(selectableRows.map((c) => c.personId)));
		if (!allTicked) setText((prev) => { const next = { ...prev }; selectableRows.forEach((c) => fillIfEmpty(next, c)); return next; });
	}

	/** Overwrites the ticked rows only; unticked rows keep whatever they hold. */
	function applyCommon() {
		setText((prev) => {
			const next = { ...prev };
			for (const c of chosen) next[c.personId] = applyIncrease(c.currentBasic as number, mode, common);
			return next;
		});
	}

	function addNotEligible(c: RaiseCandidate) {
		setAdded((prev) => [...prev, c.personId]);
		setTicked((prev) => new Set(prev).add(c.personId));
		setText((prev) => { const next = { ...prev }; if ((next[c.personId] ?? "") === "") fillIfEmpty(next, c); return next; });
	}

	function confirm() {
		if (submitting.current) return;
		submitting.current = true;
		setSaving(true);
		setError(null);
		applyAppraisalRaises({
			cycleId,
			effectiveFrom,
			payArrears: canPayArrears && payArrears,
			raises: chosen.map((c) => ({
				personId: c.personId,
				currentBasic: c.currentBasic as number,
				newBasic: parseBasic(text[c.personId] ?? ""),
				...(c.eligible !== true ? { overrideReason: (reasons[c.personId] ?? "").trim() } : {}),
			})),
		})
			.then(() => {
				setConfirming(false);
				successStamp.show(RAISE_DONE);
				onRaised();
				return latestLoad.current(false);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "The raises could not be saved"))
			.finally(() => {
				submitting.current = false;
				setSaving(false);
			});
	}

	return (
		<Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="lg" scroll="paper">
			<DialogTitle>Raise salaries</DialogTitle>
			<DialogContent dividers>
				<Stack spacing={2}>
					{error && !confirming && <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>{error}</Alert>}
					{loadError ? (
						<Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load(true)}>Retry</Button>}>{loadError}</Alert>
					) : !data ? (
						<Skeleton variant="rounded" height={240} aria-label="Loading raise list" />
					) : (
						<>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "flex-start" } }}>
								<TextField select size="small" label="Increase by" value={mode} onChange={(e) => setMode(e.target.value as IncreaseMode)} sx={{ minWidth: 140 }}>
									<MenuItem value="percent">Percent (%)</MenuItem>
									<MenuItem value="amount">Amount (₹)</MenuItem>
								</TextField>
								<TextField size="small" label={mode === "percent" ? "Percent" : "Amount"} type="number" value={common} onChange={(e) => setCommon(e.target.value)}
									slotProps={{ htmlInput: { min: 0, step: "any" } }} />
								<Button variant="outlined" onClick={applyCommon} disabled={!commonIsValid || chosen.length === 0}>Apply to ticked</Button>
							</Stack>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
								<TextField size="small" label="Effective from" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
								{canPayArrears && <FormControlLabel control={<Switch checked={payArrears} onChange={(e) => setPayArrears(e.target.checked)} />} label="Pay arrears" />}
							</Stack>
							{data.callerIsOwner && (
								<Autocomplete
									size="small" options={notEligibleOptions} value={null} blurOnSelect clearOnBlur
									getOptionLabel={(c) => `${c.name}${c.employeeCode ? ` (${c.employeeCode})` : ""}`}
									getOptionKey={(c) => c.personId}
									onChange={(_, c) => c && addNotEligible(c)}
									renderInput={(params) => <TextField {...params} label="Add someone not eligible" />}
									noOptionsText="Nobody else can be added"
								/>
							)}
							{rows.length === 0 ? (
								<Typography variant="body2" color="text.secondary">Nobody is eligible for a raise.</Typography>
							) : (
								<TableContainer sx={{ overflowX: "auto" }}>
									<Table size="small" aria-label="People to raise">
										<TableHead>
											<TableRow>
												<TableCell padding="checkbox">
													<Checkbox checked={allTicked} disabled={selectableRows.length === 0} onChange={toggleAll} slotProps={{ input: { "aria-label": "Select all" } }} />
												</TableCell>
												<TableCell>Staff</TableCell>
												<TableCell align="right">Current basic</TableCell>
												<TableCell sx={{ minWidth: 160 }}>New basic</TableCell>
												<TableCell align="right">Increase</TableCell>
											</TableRow>
										</TableHead>
										<TableBody>
											{rows.map((c) => (
												<RaiseRow key={c.personId} c={c} isTicked={ticked.has(c.personId)} value={text[c.personId] ?? ""} problem={problems.get(c.personId) ?? null}
													reason={reasons[c.personId] ?? ""} onToggle={() => toggle(c)}
													onValue={(v) => setText((prev) => ({ ...prev, [c.personId]: v }))}
													onReason={(v) => setReasons((prev) => ({ ...prev, [c.personId]: v }))} />
											))}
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
						</>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>Close</Button>
				<Button variant="contained" disabled={!canReview} onClick={() => { setError(null); setConfirming(true); }}>Review raise</Button>
			</DialogActions>
			{confirming && (
				<RaiseConfirmDialog people={chosen.length} effectiveFrom={formatDate(effectiveFrom)} totalIncrease={total} payArrears={canPayArrears && payArrears}
					saving={saving} error={error} onCancel={() => setConfirming(false)} onConfirm={confirm} />
			)}
		</Dialog>
	);
}

function RaiseRow({ c, isTicked, value, problem, reason, onToggle, onValue, onReason }: {
	c: RaiseCandidate; isTicked: boolean; value: string; problem: string | null; reason: string;
	onToggle: () => void; onValue: (v: string) => void; onReason: (v: string) => void;
}) {
	const can = selectable(c);
	const newBasic = parseBasic(value);
	const increase = can && isTicked && problem === null && Number.isFinite(newBasic) ? percentIncrease(c.currentBasic as number, newBasic) : null;
	const needsReason = can && isTicked && c.eligible !== true;
	return (
		<TableRow hover selected={isTicked && can}>
			<TableCell padding="checkbox">
				<Checkbox checked={isTicked && can} disabled={!can} onChange={onToggle} slotProps={{ input: { "aria-label": `Select ${c.name}` } }} />
			</TableCell>
			<TableCell>
				<Typography variant="body2" sx={{ fontWeight: 600 }}>{c.name}</Typography>
				<Typography variant="caption" color="text.secondary">{[c.employeeCode ?? "No staff ID", c.groupName].join(" · ")}</Typography>
				{needsReason && (
					<TextField size="small" fullWidth required multiline label={`Reason for ${c.name}`} value={reason} onChange={(e) => onReason(e.target.value)} sx={{ mt: 1, minWidth: 200 }}
						error={reason !== "" && reasonProblem(reason) !== null} helperText={reason !== "" ? reasonProblem(reason) ?? undefined : undefined} />
				)}
			</TableCell>
			<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
				{c.currentBasic === null ? "—" : money(c.currentBasic)}
				{c.currentEffectiveFrom && <Typography variant="caption" color="text.secondary" component="div">from {formatDate(c.currentEffectiveFrom)}</Typography>}
			</TableCell>
			<TableCell>
				{c.applied ? (
					<Typography variant="body2">Raised: {money(c.applied.oldBasic)} → {money(c.applied.newBasic)} from {formatDate(c.applied.effectiveFrom)}</Typography>
				) : c.blockedReason ? (
					<Typography variant="body2" color="text.secondary">{c.blockedReason}</Typography>
				) : (
					<Box>
						<TextField size="small" type="number" value={value} onChange={(e) => onValue(e.target.value)} disabled={!isTicked}
							slotProps={{ htmlInput: { min: 0, step: "0.01", "aria-label": `New basic for ${c.name}` } }}
							error={isTicked && problem !== null} helperText={isTicked && problem !== null ? problem : undefined} />
					</Box>
				)}
			</TableCell>
			<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{increase === null ? "" : `${increase}%`}</TableCell>
		</TableRow>
	);
}
