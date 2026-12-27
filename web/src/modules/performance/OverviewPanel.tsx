import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import type { CycleOverview, StaffRow } from "../../api/performance";
import { ReviewStatusChip } from "./ReviewStatusChip";
import {
	distinctValues,
	filterStaff,
	formatDate,
	formatPercent,
	NO_FILTERS,
	NOT_SET,
	orNotSet,
	REVIEW_STATUS_LABEL,
	REVIEW_STATUSES,
	type StaffFilters,
} from "./reviewFormat";

export interface OverviewPanelProps {
	/** Where the search and filter icons are shown: the page's tab row. */
	toolbarSlot: HTMLElement | null;
	overview: CycleOverview | null;
	loading: boolean;
	error: string | null;
	onRetry: () => void;
	canReview: boolean;
	canManage: boolean;
	onOpenMetrics: () => void;
}

const PAGE_SIZES = [10, 25, 50];

/** The staff table for the selected cycle. Filtering is client-side: the whole roster of a cycle arrives in one call. */
export function OverviewPanel({ toolbarSlot, overview, loading, error, onRetry, canReview, canManage, onOpenMetrics }: OverviewPanelProps) {
	const navigate = useNavigate();
	const [filters, setFilters] = useState<StaffFilters>(NO_FILTERS);
	const [page, setPage] = useState(0);
	const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

	// A different cycle or campus is a different roster: start from a clean slate.
	const cycleId = overview?.cycle.id;
	const campusId = useSelectedCampusId();
	useEffect(() => {
		setFilters(NO_FILTERS);
		setPage(0);
	}, [cycleId, campusId]);

	const staff = overview?.staff;
	const filtered = useMemo(() => filterStaff(staff ?? [], filters), [staff, filters]);
	const departments = useMemo(() => distinctValues(staff ?? [], (r) => r.department), [staff]);
	const designations = useMemo(() => distinctValues(staff ?? [], (r) => r.designation), [staff]);
	const visible = filtered.slice(page * pageSize, page * pageSize + pageSize);

	function change(patch: Partial<StaffFilters>) {
		setFilters((current) => ({ ...current, ...patch }));
		setPage(0);
	}

	const activeFilters: ActiveFilter[] = [
		...(filters.department ? [{ key: "department", label: `Department: ${filters.department === NOT_SET ? "Not set" : filters.department}`, onDelete: () => change({ department: "" }) }] : []),
		...(filters.designation ? [{ key: "designation", label: `Designation: ${filters.designation === NOT_SET ? "Not set" : filters.designation}`, onDelete: () => change({ designation: "" }) }] : []),
		...(filters.status ? [{ key: "status", label: `Status: ${REVIEW_STATUS_LABEL[filters.status]}`, onDelete: () => change({ status: "" }) }] : []),
	];

	if (error) {
		return (
			<Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}>
				{error}
			</Alert>
		);
	}
	if (loading || !overview) {
		return <OverviewSkeleton />;
	}

	const { summary, cycle } = overview;

	return (
		<Stack spacing={2.5}>
			{toolbarSlot && createPortal(
				<CompactFilterBar iconOnly searchValue={filters.search} onSearchChange={(search) => change({ search })} searchLabel="Search staff" searchPlaceholder="Name or staff ID"
					activeFilters={activeFilters} onClearAll={() => change(NO_FILTERS)}>
					<TextField select size="small" label="Department" value={filters.department} onChange={(e) => change({ department: e.target.value })}>
						<MenuItem value="">All departments</MenuItem>
						{departments.map((d) => <MenuItem key={d} value={d}>{d === NOT_SET ? "Not set" : d}</MenuItem>)}
					</TextField>
					<TextField select size="small" label="Designation" value={filters.designation} onChange={(e) => change({ designation: e.target.value })}>
						<MenuItem value="">All designations</MenuItem>
						{designations.map((d) => <MenuItem key={d} value={d}>{d === NOT_SET ? "Not set" : d}</MenuItem>)}
					</TextField>
					<TextField select size="small" label="Review status" value={filters.status} onChange={(e) => change({ status: e.target.value as StaffFilters["status"] })}>
						<MenuItem value="">All statuses</MenuItem>
						{REVIEW_STATUSES.map((s) => <MenuItem key={s} value={s}>{REVIEW_STATUS_LABEL[s]}</MenuItem>)}
					</TextField>
				</CompactFilterBar>,
				toolbarSlot,
			)}
			{!overview.metricsConfigured && (
				<Alert severity="info" action={canManage ? <Button color="inherit" size="small" onClick={onOpenMetrics}>Choose metrics</Button> : undefined}>
					No metrics are being tracked yet, so staff have no overall score. Ratings and goals still work.
				</Alert>
			)}

			<Paper variant="outlined">
				<TableContainer>
					<Table size="small" aria-label="Staff performance">
						<TableHead>
							<TableRow>
								<TableCell>Staff</TableCell>
								<TableCell>Designation</TableCell>
								<TableCell>Department</TableCell>
								<TableCell align="right">
									<Tooltip title="Share of recorded working days attended in the review period. Reported separately from the overall score.">
										<span>Attendance</span>
									</Tooltip>
								</TableCell>
								<TableCell align="right">Overall score</TableCell>
								<TableCell>Review status</TableCell>
								<TableCell>Last updated</TableCell>
								<TableCell align="right" />
							</TableRow>
						</TableHead>
						<TableBody>
							{visible.map((row) => (
								<StaffTableRow key={row.personId} row={row} canReview={canReview}
									onOpen={() => navigate(`/performance/staff/${row.personId}?cycle=${cycle.id}`)} />
							))}
							{visible.length === 0 && (
								<TableRow>
									<TableCell colSpan={9}>
										<Stack sx={{ py: 4, alignItems: "center", textAlign: "center" }} spacing={1}>
											{summary.totalStaff === 0 ? (
												<Typography variant="body2" color="text.secondary">
													No staff are in this cycle yet. Active staff appear here automatically.
												</Typography>
											) : (
												<>
													<Typography variant="body2" color="text.secondary">No staff match these filters.</Typography>
													<Button size="small" onClick={() => change(NO_FILTERS)}>Clear filters</Button>
												</>
											)}
										</Stack>
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</TableContainer>
				<TablePagination component="div" count={filtered.length} page={page} rowsPerPage={pageSize} rowsPerPageOptions={PAGE_SIZES}
					onPageChange={(_e, next) => setPage(next)} onRowsPerPageChange={(e) => { setPageSize(Number(e.target.value)); setPage(0); }} />
			</Paper>
		</Stack>
	);
}

function StaffTableRow({ row, canReview, onOpen }: { row: StaffRow; canReview: boolean; onOpen: () => void }) {
	const reviewNow = canReview && row.reviewStatus === "PENDING";
	return (
		<TableRow hover sx={{ cursor: "pointer", "&:last-child td": { borderBottom: 0 } }} onClick={onOpen}>
			<TableCell>
				<Typography variant="body2" sx={{ fontWeight: 600 }}>{row.name}</Typography>
				<Typography variant="caption" color="text.secondary">{row.employeeCode ?? "No staff ID"}</Typography>
			</TableCell>
			<TableCell>{orNotSet(row.designation)}</TableCell>
			<TableCell>{orNotSet(row.department)}</TableCell>
			<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{formatPercent(row.presencePercent)}</TableCell>
			<TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
				{formatPercent(row.overallScore)}
				{row.managerRating !== null && (
					<Typography component="div" variant="caption" color="text.secondary">Manager {row.managerRating.toFixed(1)} / 5</Typography>
				)}
			</TableCell>
			<TableCell><ReviewStatusChip status={row.reviewStatus} /></TableCell>
			<TableCell>{formatDate(row.lastUpdated)}</TableCell>
			<TableCell align="right">
				<Button size="small" variant={reviewNow ? "contained" : "outlined"}
					onClick={(e) => { e.stopPropagation(); onOpen(); }} aria-label={`${reviewNow ? "Review" : "View"} appraisal for ${row.name}`}>
					{reviewNow ? "Review" : "View"}
				</Button>
			</TableCell>
		</TableRow>
	);
}

function OverviewSkeleton() {
	return (
		<Box aria-busy="true" aria-label="Loading performance overview">
			<Skeleton variant="rounded" height={320} />
		</Box>
	);
}
