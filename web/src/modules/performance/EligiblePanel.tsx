import { useMemo, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { alpha } from "@mui/material/styles";
import EmojiEventsIcon from "@mui/icons-material/EmojiEvents";
import type { CycleOverview, StaffRow } from "../../api/performance";
import { formatPercent } from "./reviewFormat";
import { RaiseSalariesDialog } from "./RaiseSalariesDialog";

export interface EligiblePanelProps {
	overview: CycleOverview | null;
	loading: boolean;
	error: string | null;
	onRetry: () => void;
	/** PAYROLL_MANAGE: a closed cycle then offers "Raise salaries". */
	canRaise?: boolean;
	/** Called after raises were saved, to reload the overview. */
	onRaised?: () => void;
}

/** Highest score first, people without a score last, then by name. */
function byScore(a: StaffRow, b: StaffRow): number {
	if (a.overallScore !== b.overallScore) {
		if (a.overallScore === null) return 1;
		if (b.overallScore === null) return -1;
		return b.overallScore - a.overallScore;
	}
	return a.name.localeCompare(b.name);
}

/** Who is eligible for a raise in the selected cycle, as worked out by the server from each group's rules. */
export function EligiblePanel(props: EligiblePanelProps) {
	// The dialog lives here, outside the panel body, so reloading the overview after a raise does not close it.
	const [raisingCycle, setRaisingCycle] = useState<number | null>(null);
	return (
		<>
			<EligibleBody {...props} onRaise={setRaisingCycle} />
			{raisingCycle !== null && <RaiseSalariesDialog cycleId={raisingCycle} onClose={() => setRaisingCycle(null)} onRaised={() => props.onRaised?.()} />}
		</>
	);
}

function EligibleBody({ overview, loading, error, onRetry, canRaise = false, onRaise }: EligiblePanelProps & { onRaise: (cycleId: number) => void }) {
	const staff = overview?.staff;
	const eligible = useMemo(() => (staff ?? []).filter((r) => r.eligible === true).sort(byScore), [staff]);
	const notEligible = useMemo(() => (staff ?? []).filter((r) => r.eligible === false).sort(byScore), [staff]);
	const notRecorded = useMemo(() => (staff ?? []).filter((r) => r.eligible === null).sort(byScore), [staff]);

	if (error) {
		return <Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}>{error}</Alert>;
	}
	if (loading || !overview) {
		return <Skeleton variant="rounded" height={320} aria-label="Loading eligibility" />;
	}

	const open = overview.cycle.status === "OPEN";

	return (
		<Stack spacing={2.5}>
			{!open && canRaise && (
				<Box><Button variant="contained" onClick={() => onRaise(overview.cycle.id)}>Raise salaries</Button></Box>
			)}
			{notRecorded.length > 0 && (
				<Alert severity="warning">{notRecorded.length === overview.staff.length
					? "Eligibility was not recorded for this cycle, so nobody is counted as eligible."
					: "Eligibility was not recorded for some people, so they are not counted as eligible."}</Alert>
			)}
			{notRecorded.length < overview.staff.length && (
				<>
					<Stack spacing={1}>
						<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>Eligible ({eligible.length})</Typography>
						{eligible.length === 0 ? (
							<Typography variant="body2" color="text.secondary">Nobody is eligible {open ? "yet" : "in this cycle"}.</Typography>
						) : (
							<PeopleTable label="Eligible staff" rows={eligible} cycleId={overview.cycle.id} good />
						)}
					</Stack>
					{notEligible.length > 0 && (
						<Stack spacing={1}>
							<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>{open ? "Not eligible yet" : "Not eligible"} ({notEligible.length})</Typography>
							<PeopleTable label={open ? "Staff not eligible yet" : "Staff not eligible"} rows={notEligible} cycleId={overview.cycle.id} />
						</Stack>
					)}
					{notRecorded.length > 0 && (
						<Stack spacing={1}>
							<Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>Not recorded ({notRecorded.length})</Typography>
							<PeopleTable label="Staff with no recorded eligibility" rows={notRecorded} cycleId={overview.cycle.id} />
						</Stack>
					)}
				</>
			)}
		</Stack>
	);
}

function PeopleTable({ label, rows, cycleId, good = false }: { label: string; rows: StaffRow[]; cycleId: number; good?: boolean }) {
	const navigate = useNavigate();
	return (
		<Paper variant="outlined">
			<TableContainer sx={{ overflowX: "auto" }}>
				<Table size="small" aria-label={label}>
					<TableHead>
						<TableRow>
							<TableCell>Staff</TableCell>
							<TableCell>Group</TableCell>
							<TableCell align="right">Overall score</TableCell>
							<TableCell align="right">Metrics with a score</TableCell>
							<TableCell align="right">Manager rating</TableCell>
							{!good && <TableCell>Why not</TableCell>}
						</TableRow>
					</TableHead>
					<TableBody>
						{rows.map((row) => (
							<TableRow key={row.personId} hover onClick={() => navigate(`/performance/staff/${row.personId}?cycle=${cycleId}`)}
								sx={[{ cursor: "pointer" }, good && ((theme) => ({
									backgroundColor: alpha(theme.palette.success.main, 0.12),
									"&.MuiTableRow-hover:hover": { backgroundColor: alpha(theme.palette.success.main, 0.2) },
								}))]}>
								<TableCell>
									<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
										<Box>
											<Link component={RouterLink} to={`/performance/staff/${row.personId}?cycle=${cycleId}`} onClick={(e) => e.stopPropagation()}
												variant="body2" color="inherit" underline="hover" sx={{ fontWeight: 600, display: "block" }}>{row.name}</Link>
											<Typography variant="caption" color="text.secondary">{row.employeeCode ?? "No staff ID"}</Typography>
										</Box>
										{row.topPerformer && <Chip size="small" color="success" variant="outlined" icon={<EmojiEventsIcon />} label="Top performer" />}
									</Stack>
								</TableCell>
								<TableCell>{row.groupName}</TableCell>
								<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", ...(good ? { color: "success.main", fontWeight: 700 } : {}) }}>{formatPercent(row.overallScore)}</TableCell>
								<TableCell align="right">{row.scoredMetrics}</TableCell>
								<TableCell align="right">{row.managerRating === null ? "—" : `${row.managerRating.toFixed(1)} / 5`}</TableCell>
								{!good && (
									<TableCell>
										{row.reasons.map((reason) => <Typography key={reason} variant="body2">{reason}</Typography>)}
									</TableCell>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
			</TableContainer>
		</Paper>
	);
}
