import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import { ApiError } from "../../api/client";
import { closeCycle, listCycleSummaries, type AppraisalCycle } from "../../api/performance";

/** Why a cycle cannot be closed yet. */
function blockedReason(blocking: number): string {
	return `${blocking} manager ${blocking === 1 ? "review is" : "reviews are"} still pending.`;
}

/** Closing is the one irreversible step of the workflow, so it is always confirmed. Cycles are organisation-wide,
 * and the server refuses while anyone in any campus still needs a manager rating. */
export function CloseCycleDialog({ cycle, onClose, onClosed }: { cycle: AppraisalCycle; onClose: () => void; onClosed: () => void }) {
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// null while loading; if it cannot be read, the server still refuses.
	const [blocking, setBlocking] = useState<number | null>(null);

	useEffect(() => {
		let current = true;
		listCycleSummaries()
			.then((all) => current && setBlocking(all.find((s) => s.cycle.id === cycle.id)?.blockingClose ?? 0))
			.catch(() => current && setBlocking(0));
		return () => {
			current = false;
		};
	}, [cycle.id]);

	function confirm() {
		setSaving(true);
		setError(null);
		closeCycle(cycle.id)
			.then(onClosed)
			.catch((err) => {
				setError(err instanceof ApiError ? err.message : "The cycle could not be closed");
				setSaving(false);
			});
	}

	if (blocking !== null && blocking > 0) {
		return (
			<Dialog open onClose={onClose} fullWidth maxWidth="xs">
				<DialogTitle>{cycle.name} can't be closed yet</DialogTitle>
				<DialogContent>
					<DialogContentText>{blockedReason(blocking)} Counted across all campuses.</DialogContentText>
				</DialogContent>
				<DialogActions>
					<Button onClick={onClose}>OK</Button>
				</DialogActions>
			</Dialog>
		);
	}

	return (
		<Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
			<DialogTitle>Close {cycle.name}?</DialogTitle>
			<DialogContent>
				{error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
				<DialogContentText>
					Closing finalizes this cycle for everyone in it, in all campuses. Ratings can no longer be added or changed and no new goals can be set. This cannot be undone.
				</DialogContentText>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>Cancel</Button>
				<Button color="warning" variant="contained" onClick={confirm} disabled={saving || blocking === null}>{saving ? "Closing…" : "Close cycle"}</Button>
			</DialogActions>
		</Dialog>
	);
}
