import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PlaylistAddCheckIcon from "@mui/icons-material/PlaylistAddCheck";
import SettingsIcon from "@mui/icons-material/Settings";
import { ApiError } from "../../api/client";
import { listDepartments, type DepartmentResponse } from "../../api/departments";
import {
	applyDefaultLeaveDays,
	bulkAllocateLeaveBalance,
	getLeaveBalanceOverview,
	missingDefaults,
	type LeaveBalanceOverview,
	type LeaveTypeBalance,
	type StaffLeaveBalances,
} from "../../api/leaveBalances";
import { useCan } from "../../auth/useCan";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";

/** The server accepts this many staff in one allocation. */
const MAX_STAFF = 500;

type AllocationFilter = "" | "some" | "none";
const ALLOCATION_LABEL: Record<Exclude<AllocationFilter, "">, string> = { some: "Something not set", none: "Nothing set" };

function matchesAllocation(filter: AllocationFilter, staff: StaffLeaveBalances, types: LeaveBalanceOverview["leaveTypes"]): boolean {
	if (filter === "") return true;
	if (filter === "none") return staff.balances.every((b) => !b.allocationSet);
	// Unpaid leave normally has no entitlement, so it alone does not make someone's setup incomplete.
	return types.some((t) => !t.isUnpaid && t.status === "ACTIVE" && !staff.balances.find((b) => b.leaveTypeId === t.id)?.allocationSet);
}

function BalanceCell({ balance }: { balance: LeaveTypeBalance | undefined }) {
	return (
		<TableCell align="right">
			{balance?.allocationSet ? (
				`${balance.remainingDays} / ${balance.allocatedDays}`
			) : (
				<Typography variant="body2" component="span" color="text.secondary">
					Not set
				</Typography>
			)}
			{balance && balance.pendingDays > 0 && (
				<Typography variant="caption" color="warning.main" sx={{ display: "block" }}>
					{balance.pendingDays} pending
				</Typography>
			)}
		</TableCell>
	);
}

/** Organisation-wide leave balances for the top bar's academic year: one row per staff member, one "remaining / allocated"
 * column per leave type. Search, filters and the ⋮ menu are drawn into toolbarContainer, which the HR page keeps on its tab row. */
export function LeaveBalancesPanel({ toolbarContainer }: { toolbarContainer: HTMLElement | null }) {
	const navigate = useNavigate();
	const successStamp = useSuccessStamp();
	const canManage = useCan("HR_LEAVE_MANAGE");
	const selectedYearId = useSelectedAcademicYearId();
	const [departments, setDepartments] = useState<DepartmentResponse[]>([]);
	const [departmentId, setDepartmentId] = useState("");
	const [allocation, setAllocation] = useState<AllocationFilter>("");
	const [search, setSearch] = useState("");
	const [data, setData] = useState<LeaveBalanceOverview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [selected, setSelected] = useState<Set<number>>(new Set());
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [dialog, setDialog] = useState<"days" | "defaults" | null>(null);
	const [bulkTypeId, setBulkTypeId] = useState("");
	const [bulkDays, setBulkDays] = useState("");
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		listDepartments().then(setDepartments).catch(() => {});
	}, []);

	const requestId = useRef(0);
	const loadedKey = useRef<string | null>(null);

	const load = useCallback(async (year: number | null, department: string) => {
		const id = ++requestId.current;
		loadedKey.current = `${year ?? ""}|${department}`;
		try {
			const result = await getLeaveBalanceOverview(year ?? undefined, department ? Number(department) : undefined);
			if (id !== requestId.current) return;
			setData(result);
			setError(null);
			// With no top-bar year yet the server picks the current one; if the top bar then settles on that same year it is
			// already loaded.
			if (year === null) loadedKey.current = `${result.academicYearId}|${department}`;
		} catch (err) {
			if (id !== requestId.current) return;
			setError(err instanceof ApiError ? err.message : "Failed to load leave balances");
		}
	}, []);

	useEffect(() => {
		if (loadedKey.current === `${selectedYearId ?? ""}|${departmentId}`) return;
		setData(null);
		setSelected(new Set());
		setDialog(null);
		setNotice(null);
		void load(selectedYearId, departmentId);
	}, [load, selectedYearId, departmentId]);

	const rows = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return (data?.staff ?? []).filter(
			(s) =>
				(!needle || s.personName.toLowerCase().includes(needle) || s.employeeCode.toLowerCase().includes(needle)) &&
				matchesAllocation(allocation, s, data?.leaveTypes ?? []),
		);
	}, [data, search, allocation]);

	// Only what is currently visible can be allocated, so the counts shown equal what is submitted.
	const selectedRows = useMemo(() => rows.filter((r) => selected.has(r.staffProfileId)), [rows, selected]);
	const allSelected = rows.length > 0 && selectedRows.length === rows.length;
	const tooManySelected = selectedRows.length > MAX_STAFF;

	// Default days go to the ticked staff, or to everyone shown when nobody is ticked.
	const leaveTypes = data?.leaveTypes ?? [];
	const defaultsScope = selectedRows.length > 0 ? selectedRows : rows;
	const defaultsTargets = defaultsScope.filter((s) => missingDefaults(leaveTypes, s).length > 0);
	const defaultsPerType = leaveTypes
		.map((type) => ({ type, count: defaultsTargets.filter((s) => missingDefaults(leaveTypes, s).includes(type)).length }))
		.filter((entry) => entry.count > 0);
	const hasDefaults = leaveTypes.some((t) => t.status === "ACTIVE" && t.defaultAnnualDays !== null);

	function toggle(id: number) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}

	function toggleAll() {
		setSelected((prev) => {
			const next = new Set(prev);
			for (const row of rows) {
				if (allSelected) next.delete(row.staffProfileId);
				else next.add(row.staffProfileId);
			}
			return next;
		});
	}

	function openDialog(which: "days" | "defaults") {
		setMenuAnchor(null);
		setDialogError(null);
		setBulkTypeId("");
		setBulkDays("");
		setDialog(which);
	}

	async function save(action: (academicYearId: number) => Promise<() => void>) {
		if (!data || saving) return;
		setSaving(true);
		setDialogError(null);
		try {
			const showSuccess = await action(data.academicYearId);
			setDialog(null);
			setSelected(new Set());
			setNotice(null);
			showSuccess();
			await load(selectedYearId, departmentId);
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Could not save. Nothing was allocated.");
		} finally {
			setSaving(false);
		}
	}

	const saveDays = () =>
		save(async (academicYearId) => {
			const result = await bulkAllocateLeaveBalance({
				staffProfileIds: selectedRows.map((s) => s.staffProfileId),
				leaveTypeId: Number(bulkTypeId),
				academicYearId,
				allocatedDays: Number(bulkDays),
			});
			return () => setNotice(`Allocated ${result.allocatedDays} day(s) to ${result.allocatedCount} staff member(s).`);
		});

	const saveDefaults = () =>
		save(async (academicYearId) => {
			const result = await applyDefaultLeaveDays({ staffProfileIds: defaultsTargets.map((s) => s.staffProfileId), academicYearId });
			return () => successStamp.show(`Default leave days applied to ${result.staffUpdated} staff`);
		});

	const departmentName = departments.find((d) => String(d.id) === departmentId)?.name;
	const activeFilters: ActiveFilter[] = [
		...(departmentId ? [{ key: "department", label: `Department: ${departmentName ?? departmentId}`, onDelete: () => setDepartmentId("") }] : []),
		...(allocation ? [{ key: "allocation", label: `Allocation: ${ALLOCATION_LABEL[allocation]}`, onDelete: () => setAllocation("") }] : []),
	];

	const toolbar = (
		<CompactFilterBar
			iconOnly
			searchValue={search}
			onSearchChange={setSearch}
			searchLabel="Search name or code"
			activeFilters={activeFilters}
			onClearAll={() => {
				setSearch("");
				setDepartmentId("");
				setAllocation("");
			}}
			endSlot={
				canManage && (
					<>
						{selectedRows.length > 0 && (
							<Button variant="contained" size="small" disabled={tooManySelected} onClick={() => openDialog("days")}>
								Set days ({selectedRows.length})
							</Button>
						)}
						<IconButton aria-label="Leave balance actions" aria-haspopup="menu" aria-expanded={Boolean(menuAnchor)} onClick={(e) => setMenuAnchor(e.currentTarget)}>
							<MoreVertIcon fontSize="small" />
						</IconButton>
					</>
				)
			}
		>
			<TextField select label="Department" size="small" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
				<MenuItem value="">All departments</MenuItem>
				{departments.map((d) => (
					<MenuItem key={d.id} value={String(d.id)}>
						{d.name}
					</MenuItem>
				))}
			</TextField>
			<TextField select label="Allocation" size="small" value={allocation} onChange={(e) => setAllocation(e.target.value as AllocationFilter)}>
				<MenuItem value="">All staff</MenuItem>
				<MenuItem value="some">{ALLOCATION_LABEL.some}</MenuItem>
				<MenuItem value="none">{ALLOCATION_LABEL.none}</MenuItem>
			</TextField>
		</CompactFilterBar>
	);

	return (
		<Paper sx={{ p: 2.5 }}>
			{toolbarContainer && createPortal(toolbar, toolbarContainer)}
			<Stack spacing={2}>
				{notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert>}
				{error && <Alert severity="error">{error}</Alert>}
				{tooManySelected && <Alert severity="warning">Up to {MAX_STAFF} staff can be updated at a time. Filter by department to select fewer.</Alert>}
				{canManage && defaultsTargets.length > 0 && (
					<Alert
						severity="info"
						action={
							<Button size="small" onClick={() => openDialog("defaults")}>
								Apply default days
							</Button>
						}
					>
						{defaultsTargets.length} staff don't have their default leave days for this year yet.
					</Alert>
				)}
				{data && rows.length === 0 && <Alert severity="info">{data.staff.length === 0 ? "No staff to show." : "No staff match these filters."}</Alert>}
				{data && rows.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									{canManage && (
										<TableCell padding="checkbox">
											<Checkbox
												checked={allSelected}
												indeterminate={selectedRows.length > 0 && !allSelected}
												onChange={toggleAll}
												slotProps={{ input: { "aria-label": "Select all staff shown" } }}
											/>
										</TableCell>
									)}
									<TableCell>Name</TableCell>
									{data.leaveTypes.map((t) => (
										<TableCell key={t.id} align="right">
											{t.name} {t.isUnpaid && <Chip size="small" label="Unpaid" />}
										</TableCell>
									))}
								</TableRow>
							</TableHead>
							<TableBody>
								{rows.map((s) => (
									<TableRow key={s.staffProfileId} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/hr/staff/${s.staffProfileId}?tab=leave`)}>
										{canManage && (
											<TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
												<Checkbox
													checked={selected.has(s.staffProfileId)}
													onChange={() => toggle(s.staffProfileId)}
													slotProps={{ input: { "aria-label": `Select ${s.personName}` } }}
												/>
											</TableCell>
										)}
										<TableCell>{s.personName}</TableCell>
										{data.leaveTypes.map((t) => (
											<BalanceCell key={t.id} balance={s.balances.find((b) => b.leaveTypeId === t.id)} />
										))}
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>

			<Menu
				anchorEl={menuAnchor}
				open={Boolean(menuAnchor)}
				onClose={() => setMenuAnchor(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				<MenuItem disabled={!data} onClick={() => openDialog("defaults")}>
					<ListItemIcon>
						<PlaylistAddCheckIcon fontSize="small" />
					</ListItemIcon>
					Apply default days
				</MenuItem>
				<MenuItem onClick={() => navigate("/hr?tab=settings")}>
					<ListItemIcon>
						<SettingsIcon fontSize="small" />
					</ListItemIcon>
					Leave types and defaults
				</MenuItem>
			</Menu>

			<Dialog open={dialog === "days"} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
				<DialogTitle>Set leave days</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ pt: 1 }}>
						{dialogError && <Alert severity="error">{dialogError}</Alert>}
						<Alert severity="info">Replaces the days for {selectedRows.length} selected staff. If any one is rejected, nothing is changed.</Alert>
						<TextField
							select
							label="Leave type"
							size="small"
							value={bulkTypeId}
							onChange={(e) => {
								setBulkTypeId(e.target.value);
								const type = leaveTypes.find((t) => String(t.id) === e.target.value);
								setBulkDays(type?.defaultAnnualDays != null ? String(type.defaultAnnualDays) : "");
							}}
						>
							{leaveTypes.filter((t) => t.status === "ACTIVE").map((t) => (
								<MenuItem key={t.id} value={String(t.id)}>
									{t.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Days for the year"
							type="number"
							size="small"
							value={bulkDays}
							onChange={(e) => setBulkDays(e.target.value)}
							slotProps={{ htmlInput: { min: 0, step: "0.5" } }}
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialog(null)}>Cancel</Button>
					<Button variant="contained" onClick={saveDays} disabled={saving || !bulkTypeId || bulkDays === "" || selectedRows.length === 0}>
						Save
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={dialog === "defaults"} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
				<DialogTitle>Apply default days</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ pt: 1 }}>
						{dialogError && <Alert severity="error">{dialogError}</Alert>}
						{!hasDefaults ? (
							<Typography variant="body2">No leave type has default annual days yet. Add them in HR settings first.</Typography>
						) : defaultsTargets.length === 0 ? (
							<Typography variant="body2">
								{selectedRows.length > 0 ? "The selected staff" : "All staff shown"} already have days for every leave type with a default.
							</Typography>
						) : (
							<>
								<Typography variant="body2">
									Only fills in what is not set, for {selectedRows.length > 0 ? "the selected staff" : "all staff shown"}. Days already set stay as they are.
								</Typography>
								<Table size="small">
									<TableBody>
										{defaultsPerType.map(({ type, count }) => (
											<TableRow key={type.id}>
												<TableCell>{type.name}</TableCell>
												<TableCell align="right">{type.defaultAnnualDays} days</TableCell>
												<TableCell align="right">{count} staff</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
								{defaultsTargets.length > MAX_STAFF && (
									<Alert severity="warning">Up to {MAX_STAFF} staff can be updated at a time. Filter by department first.</Alert>
								)}
							</>
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialog(null)}>{defaultsTargets.length > 0 ? "Cancel" : "Close"}</Button>
					{!hasDefaults && (
						<Button variant="contained" component={RouterLink} to="/hr?tab=settings">
							Open HR settings
						</Button>
					)}
					{defaultsTargets.length > 0 && (
						<Button variant="contained" onClick={saveDefaults} disabled={saving || defaultsTargets.length > MAX_STAFF}>
							{saving ? "Applying..." : `Apply to ${defaultsTargets.length} staff`}
						</Button>
					)}
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
