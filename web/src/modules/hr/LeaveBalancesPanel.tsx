import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import { ApiError } from "../../api/client";
import { listAcademicYears, type AcademicYearResponse } from "../../api/academicYears";
import { listDepartments, type DepartmentResponse } from "../../api/departments";
import { bulkAllocateLeaveBalance, getLeaveBalanceOverview, type LeaveBalanceOverview } from "../../api/leaveBalances";
import { useCan } from "../../auth/useCan";

/** Organisation-wide leave balances: one row per staff member, one "remaining / allocated" column per leave type. */
export function LeaveBalancesPanel() {
	const navigate = useNavigate();
	const canManage = useCan("HR_LEAVE_MANAGE");
	const [years, setYears] = useState<AcademicYearResponse[]>([]);
	const [departments, setDepartments] = useState<DepartmentResponse[]>([]);
	const [yearId, setYearId] = useState("");
	const [departmentId, setDepartmentId] = useState("");
	const [search, setSearch] = useState("");
	const [onlyUnallocated, setOnlyUnallocated] = useState(false);
	const [data, setData] = useState<LeaveBalanceOverview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [selected, setSelected] = useState<Set<number>>(new Set());
	const [bulkOpen, setBulkOpen] = useState(false);
	const [bulkTypeId, setBulkTypeId] = useState("");
	const [bulkDays, setBulkDays] = useState("");
	const [bulkError, setBulkError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	useEffect(() => {
		listAcademicYears().then(setYears).catch(() => {});
		listDepartments().then(setDepartments).catch(() => {});
	}, []);

	const requestId = useRef(0);
	const loadedKey = useRef<string | null>(null);

	const load = useCallback(async (year: string, department: string) => {
		const id = ++requestId.current;
		loadedKey.current = `${year}|${department}`;
		try {
			const result = await getLeaveBalanceOverview(year ? Number(year) : undefined, department ? Number(department) : undefined);
			if (id !== requestId.current) return;
			setData(result);
			setError(null);
			// The server picks the current year when none is asked for; show that choice in the select
			// and remember it as already loaded so choosing it does not trigger a second request.
			if (!year) {
				loadedKey.current = `${result.academicYearId}|${department}`;
				setYearId(String(result.academicYearId));
			}
		} catch (err) {
			if (id !== requestId.current) return;
			setError(err instanceof ApiError ? err.message : "Failed to load leave balances");
		}
	}, []);

	useEffect(() => {
		if (loadedKey.current === `${yearId}|${departmentId}`) return;
		setData(null);
		void load(yearId, departmentId);
	}, [load, yearId, departmentId]);

	function changeYear(value: string) {
		setSelected(new Set());
		setYearId(value);
	}

	function changeDepartment(value: string) {
		setSelected(new Set());
		setDepartmentId(value);
	}

	const rows = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return (data?.staff ?? []).filter((s) => {
			if (needle && !s.personName.toLowerCase().includes(needle) && !s.employeeCode.toLowerCase().includes(needle)) return false;
			if (onlyUnallocated && s.balances.some((b) => b.allocatedDays > 0)) return false;
			return true;
		});
	}, [data, search, onlyUnallocated]);

	// Only what is currently visible can be allocated, so the button count equals what is submitted.
	const selectedVisibleIds = useMemo(() => rows.filter((r) => selected.has(r.staffProfileId)).map((r) => r.staffProfileId), [rows, selected]);

	function toggle(id: number) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}

	async function runBulk() {
		if (!bulkTypeId || bulkDays === "" || !yearId || selectedVisibleIds.length === 0) return;
		try {
			const result = await bulkAllocateLeaveBalance({
				staffProfileIds: selectedVisibleIds,
				leaveTypeId: Number(bulkTypeId),
				academicYearId: Number(yearId),
				allocatedDays: Number(bulkDays),
			});
			setBulkOpen(false);
			setSelected(new Set());
			setNotice(`Allocated ${result.allocatedDays} day(s) to ${result.allocatedCount} staff member(s).`);
			await load(yearId, departmentId);
		} catch (err) {
			setBulkError(err instanceof ApiError ? err.message : "Bulk allocation failed. Nothing was allocated.");
		}
	}

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
				<TextField select label="Academic year" size="small" value={yearId} onChange={(e) => changeYear(e.target.value)} sx={{ minWidth: 180 }}>
					{years.map((y) => (
						<MenuItem key={y.id} value={String(y.id)}>
							{y.name}
						</MenuItem>
					))}
				</TextField>
				<TextField select label="Department" size="small" value={departmentId} onChange={(e) => changeDepartment(e.target.value)} sx={{ minWidth: 180 }}>
					<MenuItem value="">All departments</MenuItem>
					{departments.map((d) => (
						<MenuItem key={d.id} value={String(d.id)}>
							{d.name}
						</MenuItem>
					))}
				</TextField>
				<TextField label="Search name or code" size="small" value={search} onChange={(e) => setSearch(e.target.value)} />
				<FormControlLabel
					control={<Checkbox checked={onlyUnallocated} onChange={(e) => setOnlyUnallocated(e.target.checked)} />}
					label="Only staff with nothing allocated"
				/>
				{canManage && (
					<Button variant="contained" size="small" disabled={selectedVisibleIds.length === 0} onClick={() => { setBulkError(null); setBulkOpen(true); }}>
						Bulk allocate ({selectedVisibleIds.length})
					</Button>
				)}
			</Box>
			{notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			{data && rows.length === 0 && <Alert severity="info">No staff match these filters.</Alert>}
			{data && rows.length > 0 && (
				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								{canManage && <TableCell padding="checkbox" />}
								<TableCell>Name</TableCell>
								<TableCell>Code</TableCell>
								<TableCell>Department</TableCell>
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
									<TableCell>{s.employeeCode}</TableCell>
									<TableCell>{s.departmentName ?? "—"}</TableCell>
									{data.leaveTypes.map((t) => {
										const b = s.balances.find((x) => x.leaveTypeId === t.id);
										return (
											<TableCell key={t.id} align="right">
												{b ? `${b.remainingDays} / ${b.allocatedDays}` : "0 / 0"}
											</TableCell>
										);
									})}
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			)}
			<Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Bulk allocate leave</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ pt: 1 }}>
						{bulkError && <Alert severity="error">{bulkError}</Alert>}
						<Alert severity="info">Sets the allocation for {selectedVisibleIds.length} selected staff. If any one is rejected, nothing is allocated.</Alert>
						<TextField select label="Leave type" size="small" value={bulkTypeId} onChange={(e) => setBulkTypeId(e.target.value)}>
							{(data?.leaveTypes ?? []).map((t) => (
								<MenuItem key={t.id} value={String(t.id)}>
									{t.name}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Allocate days" type="number" size="small" value={bulkDays} onChange={(e) => setBulkDays(e.target.value)} />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setBulkOpen(false)}>Cancel</Button>
					<Button variant="contained" onClick={runBulk} disabled={!bulkTypeId || bulkDays === ""}>
						Allocate
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
