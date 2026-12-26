import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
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
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import BlockIcon from "@mui/icons-material/Block";
import EditIcon from "@mui/icons-material/Edit";
import MailIcon from "@mui/icons-material/Mail";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import RemoveCircleIcon from "@mui/icons-material/RemoveCircle";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { MemberStatusChip } from "../../components/MemberStatusChip";
import { StaffInviteDialog } from "../../components/StaffInviteDialog";
import { ApiError } from "../../api/client";
import { listCampuses, type CampusResponse } from "../../api/campuses";
import { listMemberships, revokeMembership, type MembershipResponse } from "../../api/memberships";
import { listRoles, type RoleResponse } from "../../api/roles";
import type { StaffProfileResponse } from "../../api/staffProfiles";
import { changeUserStatus, resendInvite, type StaffInviteResponse } from "../../api/users";
import { useStaffByPerson } from "./useStaffByPerson";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";

/** One "Users" section rather than a separate plain login list and a separate "people
 * with access" list. Each table row is a PERSON (one or more OrganisationMembership rows
 * grouped by userId, see groupMembers below), not a single membership - the raw
 * one-row-per-role data still backs the detail page's own Access table. Logins are created from HR only (HR > Staff);
 * granting an additional role to someone who already has a Person/User record lives on the member detail page. */
interface MemberRow {
	userId: number;
	personName: string;
	email: string;
	phone: string | null;
	/** The HR staff profile's employee code (Staff ID), when this person is staff the caller may see. */
	memberId: string | null;
	memberStatus: "INVITED" | "ACTIVE" | "INACTIVE";
	lastLoginAt: string | null;
	memberships: MembershipResponse[];
	/** Same person on every row, so any row answers it. */
	hasStaffProfile: boolean;
	isOwner: boolean;
	/** Every role this person holds is a portal (parent/student) role. */
	portalOnly: boolean;
}

function groupMembers(memberships: MembershipResponse[], staffByPerson: Map<number, StaffProfileResponse>): MemberRow[] {
	const byUser = new Map<number, MembershipResponse[]>();
	for (const membership of memberships) {
		const rows = byUser.get(membership.userId) ?? [];
		rows.push(membership);
		byUser.set(membership.userId, rows);
	}
	return Array.from(byUser.values()).map((rows) => {
		const first = rows[0];
		const memberStatus: MemberRow["memberStatus"] = rows.some((row) => row.memberStatus === "INVITED")
			? "INVITED"
			: rows.some((row) => row.memberStatus === "ACTIVE")
				? "ACTIVE"
				: "INACTIVE";
		return {
			userId: first.userId,
			personName: first.personName,
			email: first.email,
			phone: first.phone,
			memberId: staffByPerson.get(first.personId)?.employeeCode ?? first.memberId ?? null,
			memberStatus,
			lastLoginAt: first.lastLoginAt,
			memberships: rows,
			hasStaffProfile: first.hasStaffProfile,
			isOwner: rows.some((row) => row.owner),
			portalOnly: rows.every((row) => row.rolePortal),
		};
	});
}

function formatLastActivity(row: MemberRow): string {
	if (row.lastLoginAt) return new Date(row.lastLoginAt).toLocaleString();
	return row.memberStatus === "INVITED" ? "Not yet signed in" : "Never signed in";
}

export function UsersPanel() {
	const navigate = useNavigate();
	const location = useLocation();
	// Reachable from both /members and /settings/members - drill-down stays under
	// whichever URL the caller entered from, rather than always landing on one.
	const detailBasePath = location.pathname.startsWith("/members") ? "/members" : "/settings/members";
	const [memberships, setMemberships] = useState<MembershipResponse[]>([]);
	const [roles, setRoles] = useState<RoleResponse[]>([]);
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	// Still used by "Resend invitation" for members who were invited (PENDING) before
	// members were created with an admin-set password.
	const [invite, setInvite] = useState<StaffInviteResponse | null>(null);
	// Other pages can hand a success message back through navigation state.
	const [notice, setNotice] = useState<string | null>(
		(location.state as { notice?: string } | null)?.notice ?? null,
	);

	const [search, setSearch] = useState("");
	const [roleFilter, setRoleFilter] = useState("");
	const [campusFilter, setCampusFilter] = useState("");
	const [statusFilter, setStatusFilter] = useState("");

	const canManageStaff = useCan("HR_STAFF_MANAGE");
	const { byPersonId } = useStaffByPerson();

	const [menu, setMenu] = useState<{ anchor: HTMLElement; row: MemberRow } | null>(null);

	function refresh() {
		listMemberships()
			.then(setMemberships)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load members"));
	}

	useEffect(() => {
		refresh();
		listRoles()
			.then(setRoles)
			.catch(() => undefined);
		listCampuses()
			.then(setCampuses)
			.catch(() => undefined);
	}, []);

	const members = useMemo(() => groupMembers(memberships, byPersonId), [memberships, byPersonId]);

	const filteredMembers = useMemo(() => {
		const query = search.trim().toLowerCase();
		return members.filter((row) => {
			if (query) {
				const haystack = `${row.personName} ${row.email} ${row.phone ?? ""} ${row.memberId ?? ""}`.toLowerCase();
				if (!haystack.includes(query)) return false;
			}
			if (roleFilter && !row.memberships.some((m) => String(m.roleId) === roleFilter)) return false;
			if (campusFilter === "org-wide" && !row.memberships.some((m) => m.campusId === null)) return false;
			if (campusFilter && campusFilter !== "org-wide" && !row.memberships.some((m) => String(m.campusId) === campusFilter)) {
				return false;
			}
			if (statusFilter && row.memberStatus !== statusFilter) return false;
			return true;
		});
	}, [members, search, roleFilter, campusFilter, statusFilter]);

	const activeFilters: ActiveFilter[] = [
		...(roleFilter ? [{ key: "role", label: `Role: ${roles.find((r) => String(r.id) === roleFilter)?.name ?? roleFilter}`, onDelete: () => setRoleFilter("") }] : []),
		...(campusFilter
			? [
					{
						key: "campus",
						label: `Campus: ${campusFilter === "org-wide" ? "Org-wide access only" : (campuses.find((c) => String(c.id) === campusFilter)?.name ?? campusFilter)}`,
						onDelete: () => setCampusFilter(""),
					},
				]
			: []),
		...(statusFilter ? [{ key: "status", label: `Status: ${statusFilter.charAt(0)}${statusFilter.slice(1).toLowerCase()}`, onDelete: () => setStatusFilter("") }] : []),
	];

	function campusLabel(row: MemberRow): string {
		const campusIds = new Set(row.memberships.map((m) => m.campusId));
		if (campusIds.size > 1) return "Multiple campuses";
		const [only] = campusIds;
		if (only === null || only === undefined) return "All campuses";
		return campuses.find((c) => c.id === only)?.name ?? String(only);
	}

	function closeMenu() {
		setMenu(null);
	}

	async function handleResendInvite(row: MemberRow) {
		closeMenu();
		try {
			setInvite(await resendInvite(row.userId));
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to resend invitation");
		}
	}

	async function handleDisable(row: MemberRow) {
		closeMenu();
		try {
			await changeUserStatus(row.userId, "DISABLED");
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to disable member");
		}
	}

	async function handleRevokeRole(row: MemberRow) {
		closeMenu();
		const [onlyMembership] = row.memberships;
		try {
			await revokeMembership(onlyMembership.id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to revoke role");
		}
	}

	return (
		<Stack spacing={2}>
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<CompactFilterBar
						searchValue={search}
						onSearchChange={setSearch}
						searchLabel="Search members"
						activeFilters={activeFilters}
						onClearAll={() => {
							setSearch("");
							setRoleFilter("");
							setCampusFilter("");
							setStatusFilter("");
						}}
					>
						<TextField select slotProps={SHOW_EMPTY_OPTION} size="small" label="Role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
							<MenuItem value="">All roles</MenuItem>
							{roles.map((role) => (
								<MenuItem key={role.id} value={String(role.id)}>
									{role.name}
								</MenuItem>
							))}
						</TextField>
						<TextField select slotProps={SHOW_EMPTY_OPTION} size="small" label="Campus" value={campusFilter} onChange={(e) => setCampusFilter(e.target.value)}>
							<MenuItem value="">All campuses</MenuItem>
							<MenuItem value="org-wide">Org-wide access only</MenuItem>
							{campuses.map((campus) => (
								<MenuItem key={campus.id} value={String(campus.id)}>
									{campus.name}
								</MenuItem>
							))}
						</TextField>
						<TextField select slotProps={SHOW_EMPTY_OPTION} size="small" label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
							<MenuItem value="">All statuses</MenuItem>
							<MenuItem value="ACTIVE">Active</MenuItem>
							<MenuItem value="INVITED">Invited</MenuItem>
							<MenuItem value="INACTIVE">Inactive</MenuItem>
						</TextField>
					</CompactFilterBar>

					{error && <Alert severity="error">{error}</Alert>}
					{notice && (
						<Alert severity="success" onClose={() => setNotice(null)}>
							{notice}
						</Alert>
					)}

					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Person</TableCell>
									<TableCell>Contact</TableCell>
									<TableCell>Role</TableCell>
									<TableCell>Campus</TableCell>
									<TableCell>Status</TableCell>
									<TableCell>Last activity</TableCell>
									<TableCell align="right">Actions</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{filteredMembers.map((row) => {
									const visibleRoles = row.memberships.slice(0, 2);
									const extraRoles = row.memberships.length - visibleRoles.length;
									return (
										<TableRow
											key={row.userId}
											hover
											sx={{ cursor: "pointer" }}
											onClick={() => navigate(`${detailBasePath}/${row.userId}`)}
										>
											<TableCell>
												<Typography variant="body2" sx={{ fontWeight: 600 }}>
													{row.personName}
												</Typography>
												{row.memberId && (
													<Typography variant="caption" color="text.secondary">
														Staff ID: {row.memberId}
													</Typography>
												)}
												{!row.hasStaffProfile && row.isOwner && (
													<Tooltip title="The organisation Owner is not expected to have an HR staff profile.">
														<Chip label="No HR profile" size="small" variant="outlined" sx={{ ml: row.memberId ? 1 : 0 }} />
													</Tooltip>
												)}
												{!row.hasStaffProfile && !row.isOwner && !row.portalOnly && (
													canManageStaff ? (
														<Tooltip title="This person can sign in but has no HR staff profile, so they will not appear in HR, payroll or leave. Click to add an HR profile for this person.">
															<Chip
																label="No HR profile"
																size="small"
																color="warning"
																variant="outlined"
																component={Link}
																to={`/hr/staff/new?personId=${row.memberships[0].personId}`}
																clickable
																onClick={(event: ReactMouseEvent) => event.stopPropagation()}
																sx={{ ml: row.memberId ? 1 : 0 }}
															/>
														</Tooltip>
													) : (
														<Tooltip title="This person can sign in but has no HR staff profile, so they will not appear in HR, payroll or leave. Ask someone with HR access to add the profile.">
															<Chip label="No HR profile" size="small" color="warning" variant="outlined" sx={{ ml: row.memberId ? 1 : 0 }} />
														</Tooltip>
													)
												)}
											</TableCell>
											<TableCell>
												<Typography variant="body2">{row.email}</Typography>
												<Typography variant="caption" color="text.secondary">
													{row.phone ?? "No phone on file"}
												</Typography>
											</TableCell>
											<TableCell>
												<Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap" }}>
													{visibleRoles.map((m) => (
														<Chip key={m.id} label={m.roleName} size="small" />
													))}
													{extraRoles > 0 && <Chip label={`+${extraRoles}`} size="small" variant="outlined" />}
												</Stack>
											</TableCell>
											<TableCell>{campusLabel(row)}</TableCell>
											<TableCell>
												<MemberStatusChip status={row.memberStatus} />
											</TableCell>
											<TableCell>{formatLastActivity(row)}</TableCell>
											<TableCell align="right">
												<Can anyOf={["MEMBERSHIP_MANAGE"]}>
													<IconButton
														size="small"
														onClick={(event) => {
															event.stopPropagation();
															setMenu({ anchor: event.currentTarget, row });
														}}
													>
														<MoreVertIcon fontSize="small" />
													</IconButton>
												</Can>
											</TableCell>
										</TableRow>
									);
								})}
								{filteredMembers.length === 0 && (
									<TableRow>
										<TableCell colSpan={7}>
											<Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
												No members match these filters.
											</Typography>
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</TableContainer>
				</Stack>
			</Paper>

			<Menu anchorEl={menu?.anchor} open={menu !== null} onClose={closeMenu} onClick={(e) => e.stopPropagation()}>
				<MenuItem
					onClick={() => {
						if (!menu) return;
						navigate(`${detailBasePath}/${menu.row.userId}`);
						closeMenu();
					}}
				>
					<ListItemIcon>
						<VisibilityIcon fontSize="small" />
					</ListItemIcon>
					<ListItemText>View member</ListItemText>
				</MenuItem>
				<MenuItem
					onClick={() => {
						if (!menu) return;
						navigate(`${detailBasePath}/${menu.row.userId}?action=grant`);
						closeMenu();
					}}
				>
					<ListItemIcon>
						<EditIcon fontSize="small" />
					</ListItemIcon>
					<ListItemText>Edit access</ListItemText>
				</MenuItem>
				{menu?.row.memberStatus === "INVITED" && (
					<MenuItem onClick={() => menu && handleResendInvite(menu.row)}>
						<ListItemIcon>
							<MailIcon fontSize="small" />
						</ListItemIcon>
						<ListItemText>Resend invitation</ListItemText>
					</MenuItem>
				)}
				{menu?.row.memberships.length === 1 && menu.row.memberships[0].status === "ACTIVE" && (
					<MenuItem onClick={() => menu && handleRevokeRole(menu.row)} sx={{ color: "text.secondary" }}>
						<ListItemIcon>
							<RemoveCircleIcon fontSize="small" />
						</ListItemIcon>
						<ListItemText>Revoke role</ListItemText>
					</MenuItem>
				)}
				{menu?.row.memberStatus !== "INACTIVE" && (
					<MenuItem onClick={() => menu && handleDisable(menu.row)} sx={{ color: "error.main" }}>
						<ListItemIcon>
							<BlockIcon fontSize="small" color="error" />
						</ListItemIcon>
						<ListItemText>Disable member</ListItemText>
					</MenuItem>
				)}
			</Menu>

			<StaffInviteDialog invite={invite} onClose={() => setInvite(null)} />
		</Stack>
	);
}
