import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { listPermissions, type PermissionResponse } from "../../api/permissions";
import { createRole, listRoles, updateRolePermissions, type RoleResponse } from "../../api/roles";
import { PermissionCheckboxes } from "./PermissionCheckboxes";

const ROLES_PATH = "/settings/roles";

/** Full-page editor for Settings > Roles: create a role (`/settings/roles/new`) or edit one's permissions (`/settings/roles/:roleId/permissions`). */
export function RoleEditorPage() {
	const navigate = useNavigate();
	const { roleId } = useParams<{ roleId: string }>();
	const editing = roleId !== undefined;
	const { hasAnyPermission, profile } = useAuth();
	const canManage = hasAnyPermission(["ROLE_MANAGE"]);

	const [permissions, setPermissions] = useState<PermissionResponse[] | null>(null);
	const [role, setRole] = useState<RoleResponse | null>(null);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [portal, setPortal] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const ownRoleNames = useMemo(() => new Set(profile?.roleNames ?? []), [profile]);

	useEffect(() => {
		if (!canManage) return;
		let cancelled = false;
		async function load() {
			try {
				const [catalog, roles] = await Promise.all([listPermissions(), editing ? listRoles() : Promise.resolve([])]);
				if (cancelled) return;
				if (editing) {
					const found = roles.find((candidate) => String(candidate.id) === roleId);
					if (!found) {
						setLoadError("Role not found. It may have been removed.");
						return;
					}
					setRole(found);
					setSelected(new Set(found.permissionCodes));
				}
				setPermissions(catalog);
			} catch (err) {
				if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Failed to load roles and permissions");
			}
		}
		void load();
		return () => {
			cancelled = true;
		};
	}, [canManage, editing, roleId]);

	if (!canManage) {
		return <Navigate to={ROLES_PATH} replace />;
	}

	function toggle(code: string) {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(code)) next.delete(code);
			else next.add(code);
			return next;
		});
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (submitting) return;
		setError(null);
		if (!editing && name.trim() === "") {
			setError("Role name is required");
			return;
		}
		setSubmitting(true);
		try {
			if (editing && role) {
				await updateRolePermissions(role.id, [...selected]);
			} else {
				await createRole({ name: name.trim(), description, permissionCodes: [...selected], portal });
			}
			navigate(ROLES_PATH);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : editing ? "Failed to update role permissions" : "Failed to create role");
			setSubmitting(false);
		}
	}

	const ownRole = role !== null && ownRoleNames.has(role.name);
	const title = editing ? `Edit permissions — ${role?.name ?? ""}` : "Add role";
	const ready = permissions !== null && (!editing || role !== null);

	const headingNode = (
		<>
			<IconButton aria-label="Back to roles" onClick={() => navigate(ROLES_PATH)} sx={{ ml: -1, mr: 0.5 }}>
				<ArrowBackIcon />
			</IconButton>
			<Typography variant="h6" component="h1">
				{title}
			</Typography>
		</>
	);

	return (
		<Stack spacing={2} component="form" onSubmit={handleSubmit} noValidate>
			{loadError && <Alert severity="error">{loadError}</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			{ownRole && <Alert severity="warning">You hold this role, so you can't change it - ask another administrator.</Alert>}

			{/* Until the permissions load there is no card, so the title row stands alone. */}
			{!ready && <Box sx={{ display: "flex", alignItems: "center" }}>{headingNode}</Box>}

			{!ready && !loadError && (
				<Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
					<CircularProgress aria-label="Loading" />
				</Box>
			)}

			{ready && (
				<Paper sx={{ p: 3 }}>
					<PermissionCheckboxes
						permissions={permissions}
						selected={selected}
						onToggle={toggle}
						heading={headingNode}
					>
						{!editing && (
							<Stack spacing={2}>
								<TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus fullWidth />
								<TextField label="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} fullWidth />
								<FormControlLabel
									control={<Checkbox checked={portal} onChange={(e) => setPortal(e.target.checked)} />}
									label="Portal role — holders land in the self-service portal shell instead of the admin shell"
								/>
							</Stack>
						)}
					</PermissionCheckboxes>
				</Paper>
			)}

			<Paper
				elevation={3}
				sx={{ position: "sticky", bottom: 0, zIndex: 1, p: 1.5, display: "flex", justifyContent: "flex-end", gap: 1 }}
			>
				<Button onClick={() => navigate(ROLES_PATH)}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || !ready || ownRole}>
					{editing ? "Save" : "Add"}
				</Button>
			</Paper>
		</Stack>
	);
}
