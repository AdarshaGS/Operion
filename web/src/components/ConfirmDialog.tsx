import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";

/** Small confirm step, red by default because most uses are destructive. Pass destructive={false} for one that only adds something. */
export function ConfirmDialog({
	open,
	title,
	message,
	confirmLabel,
	busy = false,
	destructive = true,
	onConfirm,
	onClose,
}: {
	open: boolean;
	title: string;
	message: string;
	confirmLabel: string;
	busy?: boolean;
	destructive?: boolean;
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
				<Button color={destructive ? "error" : "primary"} variant="contained" disabled={busy} onClick={onConfirm}>
					{confirmLabel}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
