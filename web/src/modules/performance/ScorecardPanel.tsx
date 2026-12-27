import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { ApiError } from "../../api/client";
import { getScorecard, type AppraisalCycle, type Scorecard, type ScorecardTeacher } from "../../api/performance";
import { defaultFrom, isoDate } from "./kpiFormat";
import { ScorecardTable } from "./ScorecardTable";

/**
 * {@code toolbarSlot} is the page's tab row, where the date range is shown; it starts at the cycle's own dates.
 * Metric-by-metric view of every staff member over any date range, one table per group. Selecting a person opens their appraisal page.
 */
export function ScorecardPanel({ cycle, toolbarSlot }: { cycle: AppraisalCycle | null; toolbarSlot: HTMLElement | null }) {
	const navigate = useNavigate();
	const cycleId = cycle?.id ?? null;
	const [from, setFrom] = useState(() => cycle?.startDate ?? defaultFrom());
	const [to, setTo] = useState(() => cycle?.endDate ?? isoDate(new Date()));
	const [scorecard, setScorecard] = useState<Scorecard | null>(null);
	const [error, setError] = useState<string | null>(null);

	const campusId = useSelectedCampusId();

	useEffect(() => {
		// Never show another campus's (or range's) scorecard while this one loads or the dates are not valid.
		setScorecard(null);
		setError(null);
		if (!from || !to || to < from) {
			return;
		}
		let current = true;
		getScorecard(from, to, campusId)
			.then((data) => current && setScorecard(data))
			.catch((err) => current && setError(err instanceof ApiError ? err.message : "Failed to load the scorecard"));
		return () => {
			current = false;
		};
	}, [from, to, campusId]);

	const tracksNothing = scorecard !== null && scorecard.groups.length > 0 && scorecard.groups.every((g) => g.metrics.length === 0);

	return (
		<Stack spacing={2}>
			{toolbarSlot && createPortal(
				<Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: { xs: 1, md: 0 } }}>
					<TextField label="From" type="date" size="small" sx={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
					<TextField label="To" type="date" size="small" sx={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
				</Stack>,
				toolbarSlot,
			)}
			{to < from && <Alert severity="warning">The end date cannot be before the start date.</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			{tracksNothing && (
				<Alert severity="info">No metrics are being tracked yet. Someone who manages performance can choose them under Groups and metrics in the ⋮ menu.</Alert>
			)}
			{scorecard && !tracksNothing && <ScorecardTable scorecard={scorecard} onSelect={(teacher: ScorecardTeacher) => navigate(`/performance/staff/${teacher.personId}${cycleId === null ? "" : `?cycle=${cycleId}`}`)} />}
		</Stack>
	);
}
