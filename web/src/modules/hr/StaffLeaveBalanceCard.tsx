import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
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
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import type { AcademicYearResponse } from "../../api/academicYears";
import { allocateLeaveBalance, applyDefaultLeaveDays, getStaffLeaveBalances, missingDefaults, type LeaveBalanceOverview } from "../../api/leaveBalances";
import { LeaveCreditHistoryDialog } from "./LeaveCreditHistoryDialog";

interface Props {
	staffProfileId: number;
	academicYears: AcademicYearResponse[];
}

/** All leave types for one staff member and academic year, loaded without any "Check" step. */
export function StaffLeaveBalanceCard({ staffProfileId, academicYears }: Props) {
	const [yearId, setYearId] = useState("");
	const [data, setData] = useState<LeaveBalanceOverview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [editTypeId, setEditTypeId] = useState<number | null>(null);
	const [historyType, setHistoryType] = useState<{ id: number; name: string } | null>(null);
	const [days, setDays] = useState("");
	const successStamp = useSuccessStamp();
	const [applying, setApplying] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	// Default to the current academic year (else the first listed) once the years arrive.
	useEffect(() => {
		if (yearId || academicYears.length === 0) return;
		const preferred = academicYears.find((y) => y.current) ?? academicYears[0];
		setYearId(String(preferred.id));
	}, [academicYears, yearId]);

	const requestId = useRef(0);

	const load = useCallback(async () => {
		const id = ++requestId.current;
		if (!yearId) return;
		try {
			const result = await getStaffLeaveBalances(staffProfileId, Number(yearId));
			if (id !== requestId.current) return;
			setData(result);
			setError(null);
		} catch (err) {
			if (id !== requestId.current) return;
			setError(err instanceof ApiError ? err.message : "Failed to load leave balances");
		}
	}, [staffProfileId, yearId]);

	useEffect(() => {
		setData(null);
		setError(null);
		void load();
	}, [load]);

	const row = data?.staff[0];
	const missing = row && data ? missingDefaults(data.leaveTypes, row) : [];
	const editType = data?.leaveTypes.find((t) => t.id === editTypeId);

	function openEdit(typeId: number, current: number | null) {
		setEditTypeId(typeId);
		setDays(current === null ? "" : String(current));
		setDialogError(null);
	}

	async function save() {
		if (editTypeId == null || !yearId || days === "") return;
		try {
			await allocateLeaveBalance({ staffProfileId, leaveTypeId: editTypeId, academicYearId: Number(yearId), allocatedDays: Number(days) });
			setEditTypeId(null);
			await load();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to allocate leave balance");
		}
	}

	async function applyDefaults() {
		if (!yearId || applying) return;
		setApplying(true);
		try {
			await applyDefaultLeaveDays({ staffProfileIds: [staffProfileId], academicYearId: Number(yearId) });
			successStamp.show("Default leave days applied");
			await load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to apply the default days");
		} finally {
			setApplying(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
					<Typography variant="h6">Leave balance</Typography>
					<TextField select label="Academic year" size="small" value={yearId} onChange={(e) => setYearId(e.target.value)} sx={{ minWidth: 180 }}>
						{academicYears.map((year) => (
							<MenuItem key={year.id} value={String(year.id)}>
								{year.name}
							</MenuItem>
						))}
					</TextField>
				</Stack>
				{error && <Alert severity="error">{error}</Alert>}
				{missing.length > 0 && row?.status !== "RESIGNED" && row?.status !== "TERMINATED" && (
					<Can anyOf={["HR_LEAVE_MANAGE"]}>
						<Alert
							severity="info"
							action={
								<Button size="small" disabled={applying} onClick={applyDefaults}>
									{applying ? "Applying..." : "Apply default days"}
								</Button>
							}
						>
							Not set yet: {missing.map((t) => `${t.name} (${t.defaultAnnualDays} days)`).join(", ")}
						</Alert>
					</Can>
				)}
				{data && data.leaveTypes.length === 0 && <Alert severity="info">No leave types are set up yet.</Alert>}
				{row && data.leaveTypes.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Leave type</TableCell>
									<TableCell align="right">Allocated</TableCell>
									<TableCell align="right">Used (approved)</TableCell>
									<TableCell align="right">Pending</TableCell>
									<TableCell align="right">Remaining</TableCell>
									<Can anyOf={["HR_LEAVE_MANAGE"]}>
										<TableCell />
									</Can>
								</TableRow>
							</TableHead>
							<TableBody>
								{data.leaveTypes.map((type) => {
									const b = row.balances.find((x) => x.leaveTypeId === type.id);
									const isSet = b?.allocationSet ?? false;
									return (
										<TableRow key={type.id}>
											<TableCell>
												{type.name} {type.isUnpaid && <Chip size="small" label="Unpaid" sx={{ ml: 1 }} />}
												{type.creditMethod === "MONTHLY" && (
													<Button size="small" sx={{ ml: 1 }} aria-label={`${type.name} history`} onClick={() => setHistoryType(type)}>
														History
													</Button>
												)}
											</TableCell>
											<TableCell align="right">{isSet ? b?.allocatedDays : "Not set"}</TableCell>
											<TableCell align="right">{b?.usedDays ?? 0}</TableCell>
											<TableCell align="right">{b?.pendingDays ?? 0}</TableCell>
											<TableCell align="right">{isSet ? b?.remainingDays : "—"}</TableCell>
											<Can anyOf={["HR_LEAVE_MANAGE"]}>
												<TableCell align="right">
													{type.status === "ACTIVE" && (
														<Button size="small" onClick={() => openEdit(type.id, isSet ? (b?.allocatedDays ?? 0) : type.defaultAnnualDays)}>
															{isSet ? "Adjust" : "Allocate"}
														</Button>
													)}
												</TableCell>
											</Can>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
			{historyType && yearId && (
				<LeaveCreditHistoryDialog staffProfileId={staffProfileId} leaveType={historyType} academicYearId={Number(yearId)} onClose={() => setHistoryType(null)} />
			)}
			<Dialog open={editTypeId != null} onClose={() => setEditTypeId(null)} fullWidth maxWidth="xs">
				<DialogTitle>Allocate {editType?.name} days</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ pt: 1 }}>
						{dialogError && <Alert severity="error">{dialogError}</Alert>}
						<TextField label="Allocate days" type="number" size="small" value={days} onChange={(e) => setDays(e.target.value)} autoFocus />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setEditTypeId(null)}>Cancel</Button>
					<Button variant="contained" onClick={save} disabled={days === ""}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
