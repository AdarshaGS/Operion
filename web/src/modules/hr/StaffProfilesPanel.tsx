import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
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
import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { useCan } from "../../auth/useCan";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { loadErrorMessage } from "./loadError";
import { listMemberships, type MembershipResponse } from "../../api/memberships";
import { listPersons, type PersonResponse } from "../../api/persons";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";

/** Plain-text login state: role name when an active login exists, "Invited" while the invite is pending, "—" otherwise
 * (also when the caller can't see access info - the API sends access: null then). */
function loginLabel(profile: StaffProfileResponse): string {
	const access = profile.access;
	if (!access) return "—";
	if (access.hasAccess) return access.roleName ?? "Active";
	if (access.status === "INVITED") return "Invited";
	return "—";
}

interface StaffRow {
	key: string;
	path: string;
	code: string | null;
	name: string | null;
	designation: string;
	department: string | null;
	employmentType: string | null;
	login: string;
	status: string;
	hasProfile: boolean;
}

const FILTERS = [
	{ key: "department", label: "Department" },
	{ key: "designation", label: "Designation" },
	{ key: "employmentType", label: "Employment type" },
	{ key: "status", label: "Status" },
] as const;
type StaffFilters = Record<(typeof FILTERS)[number]["key"], string>;
const NO_FILTERS: StaffFilters = { department: "", designation: "", employmentType: "", status: "" };

/** Search, filters and the ⋮ menu are drawn into toolbarContainer, which the HR page keeps on its tab row. */
export function StaffProfilesPanel({ toolbarContainer }: { toolbarContainer: HTMLElement | null }) {
	const navigate = useNavigate();
	const canManage = useCan("HR_STAFF_MANAGE");
	const [search, setSearch] = useState("");
	const [filters, setFilters] = useState<StaffFilters>(NO_FILTERS);
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [staff, setStaff] = useState<StaffProfileResponse[]>([]);
	const [personsById, setPersonsById] = useState<Map<number, PersonResponse>>(new Map());
	const [memberships, setMemberships] = useState<MembershipResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		listStaffProfiles()
			.then(setStaff)
			.catch((err) => setError(loadErrorMessage(err, "Failed to load staff")));
		listPersons()
			.then((persons) => setPersonsById(new Map(persons.map((p) => [p.id, p]))))
			.catch(() => {});
		// Members without an HR profile still belong in the staff list; a role that can't view members just sees profiles only.
		listMemberships()
			.then(setMemberships)
			.catch(() => {});
	}, []);

	// One row per member (not per role) who has no StaffProfile yet; they open on the member page.
	const membersWithoutProfile = useMemo(() => {
		const profiled = new Set(staff.map((profile) => profile.personId));
		const byUser = new Map<number, MembershipResponse[]>();
		for (const membership of memberships) {
			if (profiled.has(membership.personId) || membership.memberStatus === "INACTIVE") continue;
			byUser.set(membership.userId, [...(byUser.get(membership.userId) ?? []), membership]);
		}
		return Array.from(byUser.values()).map((rows) => ({
			userId: rows[0].userId,
			name: rows[0].personName,
			memberId: rows.find((row) => row.memberId)?.memberId ?? null,
			roles: Array.from(new Set(rows.map((row) => row.roleName))).join(", "),
			memberStatus: rows[0].memberStatus,
		}));
	}, [memberships, staff]);

	const rows = useMemo<StaffRow[]>(
		() => [
			...staff.map((profile) => {
				const person = personsById.get(profile.personId);
				return {
					key: `staff-${profile.id}`,
					path: `/hr/staff/${profile.id}`,
					code: profile.employeeCode,
					name: person ? [person.firstName, person.lastName].filter(Boolean).join(" ") : null,
					designation: profile.designationName,
					department: profile.departmentName,
					employmentType: profile.employmentType,
					login: loginLabel(profile),
					status: profile.status,
					hasProfile: true,
				};
			}),
			...membersWithoutProfile.map((member) => ({
				key: `member-${member.userId}`,
				path: `/members/${member.userId}`,
				code: member.memberId,
				name: member.name,
				designation: member.roles,
				department: null,
				employmentType: null,
				login: member.memberStatus === "INVITED" ? "Invited" : "—",
				status: member.memberStatus === "INVITED" ? "INVITED" : "NO HR PROFILE",
				hasProfile: false,
			})),
		],
		[staff, personsById, membersWithoutProfile],
	);

	const visibleRows = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return rows.filter(
			(row) =>
				(!needle || row.name?.toLowerCase().includes(needle) || row.code?.toLowerCase().includes(needle)) &&
				FILTERS.every(({ key }) => !filters[key] || row[key] === filters[key]),
		);
	}, [rows, search, filters]);

	const setFilter = (key: keyof StaffFilters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
	const activeFilters: ActiveFilter[] = FILTERS.filter(({ key }) => filters[key]).map(({ key, label }) => ({
		key,
		label: `${label}: ${filters[key]}`,
		onDelete: () => setFilter(key, ""),
	}));

	const toolbar = (
		<CompactFilterBar
			iconOnly
			searchValue={search}
			onSearchChange={setSearch}
			searchLabel="Search name or staff ID"
			activeFilters={activeFilters}
			onClearAll={() => {
				setSearch("");
				setFilters(NO_FILTERS);
			}}
			endSlot={
				canManage && (
					<IconButton aria-label="Staff actions" aria-haspopup="menu" aria-expanded={menuAnchor !== null} onClick={(e) => setMenuAnchor(e.currentTarget)}>
						<MoreVertIcon fontSize="small" />
					</IconButton>
				)
			}
		>
			{FILTERS.map(({ key, label }) => (
				<TextField key={key} select label={label} size="small" value={filters[key]} onChange={(e) => setFilter(key, e.target.value)}>
					<MenuItem value="">All</MenuItem>
					{Array.from(new Set(rows.map((row) => row[key]).filter((value): value is string => Boolean(value))))
						.sort((a, b) => a.localeCompare(b))
						.map((value) => (
							<MenuItem key={value} value={value}>
								{value}
							</MenuItem>
						))}
				</TextField>
			))}
		</CompactFilterBar>
	);

	return (
		<Paper sx={{ p: 3 }}>
			{toolbarContainer && createPortal(toolbar, toolbarContainer)}
			<Menu
				anchorEl={menuAnchor}
				open={menuAnchor !== null}
				onClose={() => setMenuAnchor(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				<MenuItem onClick={() => navigate("/hr/staff/new")}>
					<ListItemIcon>
						<AddIcon fontSize="small" />
					</ListItemIcon>
					Add staff
				</MenuItem>
			</Menu>
			<Stack spacing={2}>
				{error && <Alert severity="error">{error}</Alert>}

				{rows.length === 0 && !error && <Alert severity="info">No active staff yet.</Alert>}
				{rows.length > 0 && visibleRows.length === 0 && <Alert severity="info">No staff match your search or filters.</Alert>}

				{visibleRows.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Staff ID</TableCell>
									<TableCell>Name</TableCell>
									<TableCell>Designation</TableCell>
									<TableCell>Employment type</TableCell>
									<TableCell>Login</TableCell>
									<TableCell>Status</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{visibleRows.map((row) => (
									<TableRow key={row.key} hover sx={{ cursor: "pointer" }} onClick={() => navigate(row.path)}>
										<TableCell>{row.code ?? "—"}</TableCell>
										<TableCell>{row.name ?? "—"}</TableCell>
										<TableCell>{row.designation}</TableCell>
										<TableCell>{row.employmentType ?? "—"}</TableCell>
										<TableCell>{row.login}</TableCell>
										<TableCell>
											<Chip label={row.status} size="small" variant={row.hasProfile ? "filled" : "outlined"} />
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
		</Paper>
	);
}
