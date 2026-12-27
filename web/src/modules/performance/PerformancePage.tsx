import { useCallback, useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { useAuth } from "../../auth/AuthContext";
import { getCycleOverview, listCycleSummaries, type AppraisalCycle, type CycleOverview, type CycleSummary } from "../../api/performance";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { loadErrorMessage } from "../hr/loadError";
import { CloseCycleDialog } from "./CloseCycleDialog";
import { CreateCycleDialog } from "./CreateCycleDialog";
import { CyclesPanel } from "./CyclesPanel";
import { CycleSummaryCards } from "./CycleSummaryCards";
import { InsightsPanel } from "./InsightsPanel";
import { EligiblePanel } from "./EligiblePanel";
import { GroupsPanel } from "./GroupsPanel";
import { OverviewPanel } from "./OverviewPanel";
import { pickCycle } from "./reviewFormat";
import { ScorecardPanel } from "./ScorecardPanel";

type PerformanceTab = "staff" | "eligible" | "insights" | "scores" | "cycles" | "groups";

const MENU_PAGE_TITLES: Partial<Record<PerformanceTab, string>> = { scores: "Metric scores", cycles: "Appraisal cycles", groups: "Groups and metrics" };

/** Old links used ?tab=overview or ?tab=scorecard; both now land on Staff. */
function tabFromLink(value: string | null, canManage: boolean): PerformanceTab {
	if (value === "groups") {
		return canManage ? "groups" : "staff";
	}
	return value === "eligible" || value === "insights" || value === "scores" || value === "cycles" ? value : "staff";
}

export function PerformancePage() {
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["KPI_MANAGE"]);
	const canReview = hasAnyPermission(["KPI_REVIEW"]);
	const campusId = useSelectedCampusId();
	const [searchParams, setSearchParams] = useSearchParams();
	const navigate = useNavigate();
	// The tab lives in the address, so Back from another page and a refresh return to it.
	const tab = tabFromLink(searchParams.get("tab"), canManage);
	// Each response is tagged with the campus it was asked for, so data of an earlier campus is never shown as the current one's.
	const [summariesState, setSummariesState] = useState<{ campusId: number | null; data: CycleSummary[] } | null>(null);
	const [summariesError, setSummariesError] = useState<string | null>(null);
	const [overviewState, setOverviewState] = useState<{ campusId: number | null; data: CycleOverview } | null>(null);
	const [overviewError, setOverviewError] = useState<string | null>(null);
	const [overviewLoading, setOverviewLoading] = useState(false);
	const [creating, setCreating] = useState(false);
	const [closing, setClosing] = useState<AppraisalCycle | null>(null);
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	// The Staff tab's search and filters, and the metric scores' dates, are shown here, beside the actions menu.
	const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
	const request = useRef(0);
	const summariesRequest = useRef(0);

	const summaries = summariesState && summariesState.campusId === campusId ? summariesState.data : null;
	const cycles = useMemo(() => (summaries ?? []).map((s) => s.cycle), [summaries]);
	const requested = Number(searchParams.get("cycle")) || null;
	const cycle = pickCycle(cycles, requested);
	const cycleId = cycle?.id ?? null;
	const overview = overviewState && overviewState.campusId === campusId && overviewState.data.cycle.id === cycleId ? overviewState.data : null;
	const openSummary = (summaries ?? []).find((s) => s.cycle.status === "OPEN") ?? null;
	const openCycle = openSummary?.cycle ?? null;
	const blockingClose = openSummary?.blockingClose ?? 0;

	const loadSummaries = useCallback(() => {
		const mine = ++summariesRequest.current;
		setSummariesError(null);
		return listCycleSummaries(campusId)
			.then((data) => mine === summariesRequest.current && setSummariesState({ campusId, data }))
			.catch((err) => mine === summariesRequest.current && setSummariesError(loadErrorMessage(err, "Failed to load the appraisal cycles")));
	}, [campusId]);

	useEffect(() => {
		void loadSummaries();
	}, [loadSummaries]);

	// The totals above the tab row stay on the three tabs and metric scores, so the row does not move when switching between them.
	const needsOverview = tab !== "cycles" && tab !== "groups";
	const loadOverview = useCallback((id: number) => {
		const mine = ++request.current;
		setOverviewLoading(true);
		setOverviewError(null);
		getCycleOverview(id, campusId)
			.then((data) => mine === request.current && setOverviewState({ campusId, data }))
			.catch((err) => mine === request.current && setOverviewError(loadErrorMessage(err, "Failed to load the cycle overview")))
			.finally(() => mine === request.current && setOverviewLoading(false));
	}, [campusId]);

	// One overview call serves the totals and the Staff, Eligible and Insights tabs; switching tabs reuses it.
	useEffect(() => {
		if (needsOverview && cycleId !== null && overview?.cycle.id !== cycleId) {
			loadOverview(cycleId);
		}
	}, [needsOverview, cycleId, overview?.cycle.id, loadOverview]);

	function selectCycle(id: number) {
		show(tab, id);
	}

	/** Metric scores, cycles and groups are pages of their own, so the browser's Back leaves them for the tab they were opened from. */
	function show(next: PerformanceTab, id: number | null = requested) {
		const params: Record<string, string> = {};
		if (id !== null) {
			params.cycle = String(id);
		}
		if (next !== "staff") {
			params.tab = next;
		}
		setSearchParams(params, { replace: next === tab || !(next in MENU_PAGE_TITLES) });
	}

	function refreshAll() {
		void loadSummaries();
		if (cycleId !== null) {
			loadOverview(cycleId);
		}
	}

	/** Anything that changes cycles or scoring: drop the cached overview (it reloads on the tabs that need it) and reload the cycles. */
	function changed() {
		setOverviewState(null);
		return loadSummaries();
	}

	function closeMenu() {
		setMenuAnchor(null);
	}

	// Metric scores, cycles and groups open from the actions menu: they show a back button and their title instead of the tabs.
	const menuPageTitle = MENU_PAGE_TITLES[tab] ?? null;
	const showCycleSelector = needsOverview && cycles.length > 0;
	const noCycles = summaries !== null && cycles.length === 0;
	const createBlockedBy = openCycle ? `Close ${openCycle.name} first` : null;

	return (
		<Stack spacing={2.5}>
			{needsOverview && !noCycles && !overviewError && !summariesError && <CycleSummaryCards overview={overview} />}
			<Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: { xs: "wrap", md: "nowrap" } }}>
				{menuPageTitle ? (
					<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexGrow: 1, minWidth: 0 }}>
						<Tooltip title="Back to staff">
							<IconButton aria-label="Back to staff" onClick={() => show("staff")} sx={{ ml: -1 }}>
								<ArrowBackIcon />
							</IconButton>
						</Tooltip>
						<Typography variant="h6" component="h2">{menuPageTitle}</Typography>
					</Stack>
				) : (
					<Tabs value={tab} variant="scrollable" scrollButtons="auto" sx={{ flexGrow: 1, minWidth: 0, width: { xs: "100%", md: "auto" } }} onChange={(_e: SyntheticEvent, value: PerformanceTab) => show(value)}>
						<Tab label="Staff" value="staff" />
						<Tab label="Eligible" value="eligible" />
						<Tab label="Insights" value="insights" />
					</Tabs>
				)}
				{showCycleSelector && (
					<TextField select size="small" value={cycleId ?? ""} onChange={(e) => selectCycle(Number(e.target.value))} sx={{ minWidth: 200, ml: 1 }}
						slotProps={{ select: { inputProps: { "aria-label": "Appraisal cycle" } } }}>
						{cycles.map((c) => (
							<MenuItem key={c.id} value={c.id}>{c.name} · {c.status === "OPEN" ? "Open" : "Closed"}</MenuItem>
						))}
					</TextField>
				)}
				{(tab === "staff" || tab === "scores") && <Box ref={setToolbarSlot} sx={{ ml: 1, flexShrink: 0 }} />}
				<IconButton aria-label="Performance actions" aria-haspopup="menu" onClick={(e) => setMenuAnchor(e.currentTarget)} sx={{ ml: 1 }}>
					<MoreVertIcon />
				</IconButton>
				<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={closeMenu}>
					{tab === "groups" && (
						<MenuItem onClick={() => { closeMenu(); void navigate("/performance/groups/new"); }}>
							<ListItemText primary="Add group" />
						</MenuItem>
					)}
					{tab === "groups" && <Divider />}
					{canManage && (
						<MenuItem disabled={summaries === null || openCycle !== null} onClick={() => { closeMenu(); setCreating(true); }}>
							<ListItemText primary="Create appraisal cycle" secondary={createBlockedBy ?? undefined} />
						</MenuItem>
					)}
					<MenuItem selected={tab === "scores"} onClick={() => { closeMenu(); show("scores"); }}>
						<ListItemText primary="Metric scores" />
					</MenuItem>
					<MenuItem selected={tab === "cycles"} onClick={() => { closeMenu(); show("cycles"); }}>
						<ListItemText primary="Appraisal cycles" />
					</MenuItem>
					{canManage && (
						<MenuItem selected={tab === "groups"} onClick={() => { closeMenu(); show("groups"); }}>
							<ListItemText primary="Groups and metrics" />
						</MenuItem>
					)}
					{canManage && openCycle && (
						<MenuItem disabled={blockingClose > 0} onClick={() => { closeMenu(); setClosing(openCycle); }}>
							<ListItemText primary="Close appraisal cycle"
								secondary={blockingClose > 0 ? `${blockingClose} manager ${blockingClose === 1 ? "review" : "reviews"} pending` : openCycle.name} />
						</MenuItem>
					)}
				</Menu>
			</Box>

			{needsOverview && noCycles ? (
					<NoCycles canManage={canManage} onCreate={() => setCreating(true)} />
				) : (
					<>
						{tab === "staff" && (
							<OverviewPanel toolbarSlot={toolbarSlot} overview={overview} loading={overviewLoading || summaries === null} error={overviewError ?? summariesError}
								onRetry={refreshAll} canReview={canReview} canManage={canManage} onOpenMetrics={() => show("groups")} />
						)}
						{tab === "scores" && <ScorecardPanel key={cycleId ?? "none"} cycle={cycle} toolbarSlot={toolbarSlot} />}
						{tab === "eligible" && (
							<EligiblePanel overview={overview} loading={overviewLoading || summaries === null} error={overviewError ?? summariesError} onRetry={refreshAll}
								canRaise={hasAnyPermission(["PAYROLL_MANAGE"])} onRaised={refreshAll} />
						)}
						{tab === "insights" && (
							<InsightsPanel overview={overview} loading={overviewLoading || summaries === null} error={overviewError ?? summariesError}
								onRetry={refreshAll} canManage={canManage} onOpenMetrics={() => show("groups")} />
						)}
					</>
				)}
				{tab === "cycles" && (
					<CyclesPanel summaries={summaries} error={summariesError} onRetry={() => void loadSummaries()} canManage={canManage}
						onCreate={() => setCreating(true)} onOpenCycle={(id) => show("staff", id)}
						onChanged={() => void changed()} />
				)}
				{tab === "groups" && canManage && <GroupsPanel onSaved={() => setOverviewState(null)} />}

				{creating && (
				<CreateCycleDialog onClose={() => setCreating(false)}
					onCreated={(created) => {
						setCreating(false);
						void changed().then(() => selectCycle(created.id));
					}} />
			)}
			{closing && (
				<CloseCycleDialog cycle={closing} onClose={() => setClosing(null)}
					onClosed={() => { setClosing(null); void changed(); }} />
			)}
		</Stack>
	);
}

function NoCycles({ canManage, onCreate }: { canManage: boolean; onCreate: () => void }) {
	return (
		<Paper variant="outlined" sx={{ p: 5, textAlign: "center" }}>
			<Stack spacing={1.5} sx={{ alignItems: "center" }}>
				<Typography variant="h6">No appraisal cycles yet</Typography>
				<Typography color="text.secondary" sx={{ maxWidth: 480 }}>
					An appraisal cycle is a named review period. Once one exists, you can see which staff are pending review, record ratings and set goals.
				</Typography>
				{canManage ? (
					<Button variant="contained" startIcon={<AddIcon />} onClick={onCreate}>Create appraisal cycle</Button>
				) : (
					<Typography variant="body2" color="text.secondary">Ask an administrator who manages performance to create the first cycle.</Typography>
				)}
			</Stack>
		</Paper>
	);
}
