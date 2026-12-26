import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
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
import Tooltip from "@mui/material/Tooltip";
import { PanelTitle } from "./PanelTitle";
import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { useAuth } from "../../auth/AuthContext";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { changeRoleStatus, listRoles, updateRolePortalFlag, type RoleResponse } from "../../api/roles";

export function RolesPanel() {
	const { profile } = useAuth();
	const ownRoleNames = useMemo(() => new Set(profile?.roleNames ?? []), [profile]);
	const [roles, setRoles] = useState<RoleResponse[]>([]);
	const navigate = useNavigate();
	const [error, setError] = useState<string | null>(null);
	const [menu, setMenu] = useState<{ anchor: HTMLElement; role: RoleResponse } | null>(null);

	function refresh() {
		listRoles()
			.then(setRoles)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load roles"));
	}

	useEffect(() => {
		refresh();
	}, []);

	async function toggleStatus(role: RoleResponse) {
		try {
			await changeRoleStatus(role.id, role.status === "ACTIVE" ? "INACTIVE" : "ACTIVE");
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to change role status");
		}
	}

	async function togglePortal(role: RoleResponse) {
		try {
			await updateRolePortalFlag(role.id, !role.portal);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to change role's portal flag");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<PanelTitle>Roles</PanelTitle>
					<Can anyOf={["ROLE_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={() => navigate("/settings/roles/new")}>
							Add role
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Name</TableCell>
								<TableCell>Description</TableCell>
								<TableCell>Permissions</TableCell>
								<TableCell>Status</TableCell>
								<TableCell align="right">Actions</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{roles.map((role) => (
								<TableRow key={role.id}>
									<TableCell>
										{role.name}
										{role.systemDefault && <Chip label="system" size="small" sx={{ ml: 1 }} />}
										{role.portal && <Chip label="portal" size="small" color="info" sx={{ ml: 1 }} />}
									</TableCell>
									<TableCell>{role.description}</TableCell>
									<TableCell>{role.permissionCodes.length}</TableCell>
									<TableCell>
										<Chip label={role.status} size="small" />
									</TableCell>
									<TableCell align="right">
										{ownRoleNames.has(role.name) ? (
											<Tooltip title="You hold this role, so you can't change it - ask another administrator">
												<Chip label="your role" size="small" variant="outlined" />
											</Tooltip>
										) : (
											<Can anyOf={["ROLE_MANAGE"]}>
												<IconButton size="small" aria-label="Role actions" onClick={(event) => setMenu({ anchor: event.currentTarget, role })}>
													<MoreVertIcon fontSize="small" />
												</IconButton>
											</Can>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>

			<Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
				<MenuItem
					onClick={() => {
						if (menu) navigate(`/settings/roles/${menu.role.id}/permissions`);
						setMenu(null);
					}}
				>
					Edit permissions
				</MenuItem>
				{menu && !menu.role.systemDefault && (
					<MenuItem
						onClick={() => {
							togglePortal(menu.role);
							setMenu(null);
						}}
					>
						{menu.role.portal ? "Unmark portal" : "Mark as portal role"}
					</MenuItem>
				)}
				{menu && !menu.role.systemDefault && (
					<MenuItem
						onClick={() => {
							toggleStatus(menu.role);
							setMenu(null);
						}}
						sx={{ color: menu.role.status === "ACTIVE" ? "error.main" : undefined }}
					>
						{menu.role.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
					</MenuItem>
				)}
			</Menu>
		</Paper>
	);
}
