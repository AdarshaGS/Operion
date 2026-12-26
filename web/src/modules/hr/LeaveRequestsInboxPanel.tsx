import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { loadErrorMessage } from "./loadError";
import { approveLeaveRequest, listLeaveRequests, rejectLeaveRequest, type LeaveRequestResponse } from "../../api/leaveRequests";
import { listLeaveTypes, type LeaveTypeResponse } from "../../api/leaveTypes";
import { listPersons, type PersonResponse } from "../../api/persons";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import { UpcomingDaysOff } from "../../components/UpcomingDaysOff";
import { LeaveCoverPanel } from "./LeaveCoverPanel";

/** Org-wide "pending approvals" inbox - the natural core-flow entry point for HR, backed by
 * the new staffProfileId-less GET /api/v1/hr/leave-requests?status=PENDING added for this. */
export function LeaveRequestsInboxPanel({ onPendingCount }: { onPendingCount?: (count: number) => void } = {}) {
	const navigate = useNavigate();
	const [requests, setRequests] = useState<LeaveRequestResponse[]>([]);
	const [staffById, setStaffById] = useState<Map<number, StaffProfileResponse>>(new Map());
	const [personsById, setPersonsById] = useState<Map<number, PersonResponse>>(new Map());
	const [leaveTypesById, setLeaveTypesById] = useState<Map<number, LeaveTypeResponse>>(new Map());
	const [error, setError] = useState<string | null>(null);
	const [coverOpen, setCoverOpen] = useState<Set<number>>(new Set());

	function toggleCover(id: number) {
		setCoverOpen((open) => {
			const next = new Set(open);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}

	function refresh() {
		listLeaveRequests({ status: "PENDING" })
			.then(setRequests)
			.catch((err) => setError(loadErrorMessage(err, "Failed to load pending leave requests")));
	}

	useEffect(refresh, []);
	useEffect(() => {
		onPendingCount?.(requests.length);
	}, [requests, onPendingCount]);
	useEffect(() => {
		listStaffProfiles()
			.then((staff) => setStaffById(new Map(staff.map((s) => [s.id, s]))))
			.catch(() => {});
		listPersons()
			.then((persons) => setPersonsById(new Map(persons.map((p) => [p.id, p]))))
			.catch(() => {});
		listLeaveTypes()
			.then((types) => setLeaveTypesById(new Map(types.map((t) => [t.id, t]))))
			.catch(() => {});
	}, []);

	function staffLabel(staffProfileId: number): string {
		const profile = staffById.get(staffProfileId);
		if (!profile) return `Staff #${staffProfileId}`;
		const person = personsById.get(profile.personId);
		return person ? `${person.firstName} ${person.lastName} (${profile.employeeCode})` : profile.employeeCode;
	}

	async function handleApprove(id: number) {
		try {
			await approveLeaveRequest(id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to approve leave request");
		}
	}

	async function handleReject(id: number) {
		try {
			await rejectLeaveRequest(id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to reject leave request");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Pending leave requests</Typography>
					{requests.length === 0 && !error && (
						<Box sx={{ display: "flex", alignItems: "center", gap: 0.75, color: "text.secondary" }}>
							<InfoOutlinedIcon fontSize="small" />
							<Typography variant="body2">No pending leave requests</Typography>
						</Box>
					)}
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				{requests.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Staff</TableCell>
									<TableCell>Leave type</TableCell>
									<TableCell>Start</TableCell>
									<TableCell>End</TableCell>
									<TableCell>Days</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
									{requests.map((request) => (
										<Fragment key={request.id}>
											<TableRow hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/hr/staff/${request.staffProfileId}`)}>
												<TableCell>{staffLabel(request.staffProfileId)}</TableCell>
												<TableCell>{leaveTypesById.get(request.leaveTypeId)?.name ?? `#${request.leaveTypeId}`}</TableCell>
												<TableCell>{request.startDate}</TableCell>
												<TableCell>{request.endDate}</TableCell>
												<TableCell>{request.numberOfDays}</TableCell>
												<TableCell onClick={(e) => e.stopPropagation()}>
													<Button size="small" aria-expanded={coverOpen.has(request.id)} onClick={() => toggleCover(request.id)}>
														{coverOpen.has(request.id) ? "Hide cover" : "Timetable cover"}
													</Button>
													<Can anyOf={["HR_LEAVE_MANAGE"]}>
														<Button size="small" onClick={() => handleApprove(request.id)}>
															Approve
														</Button>
														<Button size="small" color="error" onClick={() => handleReject(request.id)}>
															Reject
														</Button>
													</Can>
												</TableCell>
											</TableRow>
											{coverOpen.has(request.id) && (
												<TableRow>
													<TableCell colSpan={6}>
														<LeaveCoverPanel
															personId={staffById.get(request.staffProfileId)?.personId ?? null}
															startDate={request.startDate}
															endDate={request.endDate}
															numberOfDays={request.numberOfDays}
														/>
													</TableCell>
												</TableRow>
											)}
										</Fragment>
									))}
							</TableBody>
						</Table>
					</TableContainer>
				)}

				<Divider />
				<UpcomingDaysOff variant="list" />
			</Stack>
		</Paper>
	);
}
