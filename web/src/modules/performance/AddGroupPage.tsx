import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useAuth } from "../../auth/AuthContext";
import { listGroups, type AppraisalGroup } from "../../api/performance";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { loadErrorMessage } from "../hr/loadError";
import { useGroupForm } from "./useGroupForm";

const GROUPS_PAGE = "/performance?tab=groups";

/** Adds a group of staff. Back, Cancel and Save all return to Groups and metrics. */
export function AddGroupPage() {
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["KPI_MANAGE"]);
	const navigate = useNavigate();
	const location = useLocation();
	const [campusId] = useState(useSelectedCampusId());
	const [groups, setGroups] = useState<AppraisalGroup[] | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Loaded once: the form needs the groups' names and designations, not their campus counts, and a reload would lose what was typed.
	const load = useCallback(() => {
		setError(null);
		listGroups(campusId).then(setGroups).catch((err) => setError(loadErrorMessage(err, "Failed to load the groups")));
	}, [campusId]);

	useEffect(() => {
		if (canManage) {
			load();
		}
	}, [canManage, load]);

	/** Goes back in history, so the browser's Back does not return to this form; a page opened by its address has no history. */
	function leave() {
		if (location.key === "default") {
			void navigate(GROUPS_PAGE, { replace: true });
		} else {
			void navigate(-1);
		}
	}

	if (!canManage) {
		return <Navigate to="/performance" replace />;
	}
	return (
		<Stack spacing={2.5}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
				<Tooltip title="Back to groups and metrics">
					<IconButton aria-label="Back to groups and metrics" onClick={leave} sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h6" component="h1">Add group</Typography>
			</Stack>
			{error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={load}>Retry</Button>}>{error}</Alert>}
			{groups === null && !error && <Skeleton variant="rounded" height={400} aria-label="Loading the form" />}
			{groups !== null && <AddGroupForm groups={groups} onDone={leave} />}
		</Stack>
	);
}

function AddGroupForm({ groups, onDone }: { groups: AppraisalGroup[]; onDone: () => void }) {
	const { fields, saving, canSave, save } = useGroupForm({ group: null, groups, onSaved: onDone });
	return (
		<Paper variant="outlined" sx={{ p: 3 }}>
			{fields}
			<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end", mt: 2 }}>
				<Button onClick={onDone} disabled={saving}>Cancel</Button>
				<Button variant="contained" onClick={save} disabled={!canSave}>{saving ? "Saving…" : "Save"}</Button>
			</Stack>
		</Paper>
	);
}
