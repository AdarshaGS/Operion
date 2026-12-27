import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import PaidOutlinedIcon from "@mui/icons-material/PaidOutlined";
import { ApiError } from "../../api/client";
import { applyAppraisalRaises, getAppraisalRaise, type RaiseCandidate } from "../../api/performance";
import { useAuth } from "../../auth/AuthContext";
import { SectionCard } from "../../components/DashboardKit";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { money, todayIso } from "../payroll/format";
import { RaiseConfirmDialog, RaiseLine as Line } from "../payroll/RaiseConfirmDialog";
import { MAX_REASON_LENGTH, RAISE_DONE, arrearsPossible, basicFromPercent, parseBasic, percentIncrease, reasonProblem, rowProblem, totalIncrease } from "../payroll/raiseMath";
import { formatDate } from "./reviewFormat";

const OWNER_ONLY = "Only the school owner can give a raise to someone who is not eligible";

/** Turns a closed appraisal into a new salary structure version, confirmed per person. Only for PAYROLL_MANAGE. */
export function SalaryRaiseSection({ cycleId, personId }: { cycleId: number; personId: number }) {
	const { hasAnyPermission } = useAuth();
	const allowed = hasAnyPermission(["PAYROLL_MANAGE"]);
	const [state, setState] = useState<RaiseCandidate | null>(null);
	const [hidden, setHidden] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);

	/** The appraisal on screen now, so a reload that ends after moving to another one is ignored. */
	const shownKey = useRef("");

	const load = useCallback((isCurrent: () => boolean) => {
		setLoadError(null);
		return getAppraisalRaise(cycleId, personId)
			.then((raise) => isCurrent() && setState(raise))
			.catch((err) => {
				if (!isCurrent()) {
					return;
				}
				if (err instanceof ApiError && err.status === 403) {
					setHidden(true);
				} else {
					setLoadError(err instanceof ApiError ? err.message : "The salary raise could not be loaded");
				}
			});
	}, [cycleId, personId]);

	useEffect(() => {
		shownKey.current = `${cycleId}:${personId}`;
		setState(null);
		setHidden(false);
		if (!allowed) {
			return;
		}
		let current = true;
		void load(() => current);
		return () => {
			current = false;
		};
	}, [load, allowed, cycleId, personId]);

	function reload() {
		const shown = shownKey.current;
		return load(() => shownKey.current === shown);
	}

	if (!allowed || hidden) {
		return null;
	}

	return (
		<SectionCard title="Salary raise" icon={<PaidOutlinedIcon fontSize="small" />} tint="green">
			{loadError ? (
				<Alert severity="error" action={<Button color="inherit" size="small" onClick={reload}>Retry</Button>}>{loadError}</Alert>
			) : !state ? (
				<Skeleton variant="rounded" height={80} />
			) : state.applied ? (
				<Stack spacing={0.75}>
					<Alert severity="success" sx={{ mb: 0.5 }}>{RAISE_DONE}</Alert>
					<Line label="Basic salary">{money(state.applied.oldBasic)} → {money(state.applied.newBasic)}</Line>
					<Line label="Effective from">{formatDate(state.applied.effectiveFrom)}</Line>
					<Line label="Applied on">{formatDate(state.applied.appliedAt)}</Line>
					{state.applied.overrideReason && <Line label="Reason">{state.applied.overrideReason}</Line>}
				</Stack>
			) : state.blockedReason ? (
				<Typography variant="body2" color="text.secondary">{state.blockedReason}</Typography>
			) : state.currentBasic === null ? (
				<Typography variant="body2" color="text.secondary">A raise cannot be given for this appraisal.</Typography>
			) : state.eligible !== true && !state.callerIsOwner ? (
				<Stack spacing={0.5}>
					{state.reasons.length > 0
						? state.reasons.map((reason) => <Typography key={reason} variant="body2">{reason}</Typography>)
						: <Typography variant="body2">Eligibility was not recorded for this cycle.</Typography>}
					<Typography variant="body2" color="text.secondary">{OWNER_ONLY}.</Typography>
				</Stack>
			) : (
				<RaiseForm key={`${cycleId}:${personId}`} cycleId={cycleId} personId={personId} candidate={state} currentBasic={state.currentBasic}
					onApplied={reload} />
			)}
		</SectionCard>
	);
}

function RaiseForm({ cycleId, personId, candidate, currentBasic, onApplied }: {
	cycleId: number; personId: number; candidate: RaiseCandidate; currentBasic: number; onApplied: () => Promise<unknown>;
}) {
	const needsReason = candidate.eligible !== true;
	const prefill = candidate.raisePercent === null ? null : basicFromPercent(currentBasic, String(candidate.raisePercent));
	const [pct, setPct] = useState(candidate.raisePercent === null ? "" : String(candidate.raisePercent));
	const [basic, setBasic] = useState(prefill === null ? "" : String(prefill));
	const [effectiveFrom, setEffectiveFrom] = useState("");
	const [reason, setReason] = useState("");
	const [payArrears, setPayArrears] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const successStamp = useSuccessStamp();
	const submitting = useRef(false);

	const currentEffectiveFrom = candidate.currentEffectiveFrom;
	const canPayArrears = arrearsPossible(effectiveFrom, todayIso());
	const newBasic = parseBasic(basic);
	const problem = basic.trim() === "" ? null : rowProblem({ newText: basic, currentBasic, effectiveFrom, currentEffectiveFrom });
	const reasonError = needsReason ? reasonProblem(reason) : null;
	const valid = basic.trim() !== "" && problem === null && effectiveFrom !== "" && reasonError === null;
	const diff = valid ? totalIncrease([{ currentBasic, newBasic }]) : 0;

	function changePct(value: string) {
		setPct(value);
		const next = basicFromPercent(currentBasic, value);
		setBasic(next === null ? "" : String(next));
	}

	function changeBasic(value: string) {
		setBasic(value);
		const b = parseBasic(value);
		const p = Number.isFinite(b) ? percentIncrease(currentBasic, b) : null;
		setPct(p === null ? "" : String(p));
	}

	function confirm() {
		if (submitting.current) {
			return;
		}
		submitting.current = true;
		setSaving(true);
		setError(null);
		applyAppraisalRaises({
			cycleId, effectiveFrom, payArrears: canPayArrears && payArrears,
			raises: [{ personId, currentBasic, newBasic, ...(needsReason ? { overrideReason: reason.trim() } : {}) }],
		})
			.then(() => {
				successStamp.show(RAISE_DONE);
				return onApplied();
			})
			.catch((err) => {
				setError(err instanceof ApiError ? err.message : "The raise could not be applied");
				submitting.current = false;
				setSaving(false);
			});
	}

	return (
		<Stack spacing={2} component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); if (valid) { setError(null); setConfirming(true); } }}>
			<Box>
				<Typography variant="caption" color="text.secondary">
					{currentEffectiveFrom && currentEffectiveFrom > todayIso() ? "Basic salary already scheduled" : "Current basic salary"}
				</Typography>
				<Typography variant="body1" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{money(currentBasic)}</Typography>
				{currentEffectiveFrom && <Typography variant="caption" color="text.secondary">Effective from {formatDate(currentEffectiveFrom)}</Typography>}
			</Box>
			{needsReason && (
				<Stack spacing={1}>
					{candidate.reasons.length > 0
						? candidate.reasons.map((r) => <Typography key={r} variant="body2">{r}</Typography>)
						: <Typography variant="body2">Eligibility was not recorded for this cycle.</Typography>}
					<TextField size="small" label="Reason for the raise" required multiline minRows={2} value={reason} onChange={(e) => setReason(e.target.value)}
						error={reason !== "" && reasonError !== null} helperText={reason !== "" ? reasonError ?? undefined : undefined} slotProps={{ htmlInput: { maxLength: MAX_REASON_LENGTH } }} />
				</Stack>
			)}
			<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
				<TextField size="small" label="Raise (%)" type="number" value={pct} onChange={(e) => changePct(e.target.value)} slotProps={{ htmlInput: { min: 0, step: "any" } }} />
				<TextField size="small" label="New basic salary" type="number" value={basic} onChange={(e) => changeBasic(e.target.value)} slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
					error={problem !== null} helperText={problem ?? undefined} />
			</Stack>
			<TextField size="small" label="Effective from" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
			{canPayArrears && (
				<FormControlLabel control={<Checkbox checked={payArrears} onChange={(e) => setPayArrears(e.target.checked)} />} label="Pay arrears" />
			)}
			{error && !confirming && <Alert severity="error" sx={{ whiteSpace: "pre-line" }}>{error}</Alert>}
			<Box><Button type="submit" variant="contained" size="small" disabled={!valid}>Review raise</Button></Box>

			{confirming && (
				<RaiseConfirmDialog people={1} change={{ oldBasic: currentBasic, newBasic }} effectiveFrom={formatDate(effectiveFrom)} totalIncrease={diff} payArrears={canPayArrears && payArrears}
					saving={saving} error={error} onCancel={() => setConfirming(false)} onConfirm={confirm} />
			)}
		</Stack>
	);
}
