import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { ApiError } from "../../api/client";
import { deleteGroup, listGroups, type AppraisalGroup } from "../../api/performance";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { loadErrorMessage } from "../hr/loadError";
import { designationsSummary, eligibilitySummary, metricsSummary, raiseSummary } from "./groupFormat";
import { GroupDialog } from "./GroupDialog";

/**
 * Groups of staff and what each group is scored on and needs to be eligible for a raise. A read-only list: Edit opens a dialog.
 * Nothing is tracked until a group switches a metric on. Changing a group affects open cycles; closed cycles keep what they stored.
 */
export function GroupsPanel({ onSaved }: { onSaved?: () => void }) {
	const campusId = useSelectedCampusId();
	const [groups, setGroups] = useState<AppraisalGroup[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	/** Holds the list as it was when the dialog opened, so reloading the list never closes it and loses what was typed. */
	const [editing, setEditing] = useState<{ group: AppraisalGroup; groups: AppraisalGroup[] } | null>(null);
	const [deleting, setDeleting] = useState<AppraisalGroup | null>(null);
	const [menu, setMenu] = useState<{ anchor: HTMLElement; group: AppraisalGroup } | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const request = useRef(0);

	const load = useCallback(() => {
		const mine = ++request.current;
		setError(null);
		return listGroups(campusId)
			.then((list) => mine === request.current && setGroups(list))
			.catch((err) => mine === request.current && setError(loadErrorMessage(err, "Failed to load the groups")));
	}, [campusId]);
	const latestLoad = useRef(load);

	useEffect(() => {
		latestLoad.current = load;
		setGroups(null);
		void load();
	}, [load]);

	return (
		<Stack spacing={2}>
			{error && <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
			{notice && <Alert severity="success" onClose={() => setNotice(null)}>{notice}</Alert>}
			{groups === null && !error && <Skeleton variant="rounded" height={200} aria-label="Loading groups" />}
			{groups !== null && (
				<Paper variant="outlined" sx={{ overflowX: "auto" }}>
					<Table size="small" aria-label="Groups">
						<TableHead>
							<TableRow>
								<TableCell>Group</TableCell>
								<TableCell>Designations</TableCell>
								<TableCell>Metrics</TableCell>
								<TableCell>Eligible when</TableCell>
								<TableCell>Raise</TableCell>
								<TableCell align="right">Staff</TableCell>
								<TableCell align="right" />
							</TableRow>
						</TableHead>
						<TableBody>
							{groups.map((g) => (
								<TableRow key={g.id}>
									<TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
										{g.name}
										{g.isDefault && <Chip size="small" label="Default" sx={{ ml: 1 }} />}
									</TableCell>
									<TableCell>{designationsSummary(g)}</TableCell>
									<TableCell>{metricsSummary(g)}</TableCell>
									<TableCell>{eligibilitySummary(g)}</TableCell>
									<TableCell>{raiseSummary(g)}</TableCell>
									<TableCell align="right">{g.staffCount}</TableCell>
									<TableCell align="right">
										<IconButton size="small" aria-label={`Actions for ${g.name}`} aria-haspopup="menu" onClick={(e) => setMenu({ anchor: e.currentTarget, group: g })}>
											<MoreVertIcon fontSize="small" />
										</IconButton>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Paper>
			)}
			<Menu anchorEl={menu?.anchor ?? null} open={menu !== null} onClose={() => setMenu(null)}>
				<MenuItem onClick={() => { setEditing({ group: menu!.group, groups: groups ?? [] }); setMenu(null); }}><ListItemText primary="Edit" /></MenuItem>
				{menu && !menu.group.isDefault && (
					<MenuItem onClick={() => { setDeleting(menu.group); setMenu(null); }}><ListItemText primary="Delete group" /></MenuItem>
				)}
			</Menu>

			{editing !== null && (
				<GroupDialog group={editing.group} groups={editing.groups} onClose={() => setEditing(null)}
					onSaved={() => { setEditing(null); setNotice("Group saved"); void latestLoad.current(); onSaved?.(); }} />
			)}
			{deleting && (
				<DeleteGroupDialog group={deleting} onClose={() => setDeleting(null)}
					onDeleted={() => { setDeleting(null); setNotice("Group deleted"); void latestLoad.current(); onSaved?.(); }} />
			)}
		</Stack>
	);
}

function DeleteGroupDialog({ group, onClose, onDeleted }: { group: AppraisalGroup; onClose: () => void; onDeleted: () => void }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	function confirm() {
		setBusy(true);
		setError(null);
		deleteGroup(group.id)
			.then(onDeleted)
			.catch((err) => {
				setError(err instanceof ApiError ? err.message : "The group could not be deleted");
				setBusy(false);
			});
	}
	return (
		<Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
			<DialogTitle>Delete {group.name}?</DialogTitle>
			<DialogContent>
				{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
				<DialogContentText>
					Its people move to the default group and are scored on its metrics. Closed cycles keep the results they stored.
				</DialogContentText>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={busy}>Cancel</Button>
				<Button color="error" variant="contained" onClick={confirm} disabled={busy}>{busy ? "Deleting…" : "Delete group"}</Button>
			</DialogActions>
		</Dialog>
	);
}
