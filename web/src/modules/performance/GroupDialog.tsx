import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import type { AppraisalGroup } from "../../api/performance";
import { useGroupForm } from "./useGroupForm";

export interface GroupDialogProps {
	group: AppraisalGroup;
	groups: AppraisalGroup[];
	onClose: () => void;
	onSaved: (group: AppraisalGroup) => void;
}

/** Changes an existing group. A new one is added on its own page, AddGroupPage. */
export function GroupDialog({ group, groups, onClose, onSaved }: GroupDialogProps) {
	const { fields, saving, canSave, save } = useGroupForm({ group, groups, onSaved });
	return (
		<Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="md">
			<DialogTitle>{`Edit ${group.name}`}</DialogTitle>
			<DialogContent>
				<Box sx={{ pt: 1 }}>{fields}</Box>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>Cancel</Button>
				<Button variant="contained" onClick={save} disabled={!canSave}>{saving ? "Saving…" : "Save"}</Button>
			</DialogActions>
		</Dialog>
	);
}
