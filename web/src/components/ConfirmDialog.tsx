import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";

/** Small confirm step for destructive actions (revoking sessions). */
export function ConfirmDialog({
	open,
	title,
	message,
	confirmLabel,
	busy = false,
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	message: string;
	confirmLabel: string;
	busy?: boolean;
	onConfirm: () => void;
	onClose: () => void;
}) {
	return (
		<Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
			<DialogTitle>{title}</DialogTitle>
			<DialogContent>
				<DialogContentText>{message}</DialogContentText>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button color="error" variant="contained" disabled={busy} onClick={onConfirm}>
					{confirmLabel}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
