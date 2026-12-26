import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { resetUserPassword } from "../../api/users";
import { ConfirmDialog } from "../../components/ConfirmDialog";

/** Admin-initiated password reset for one user. The organisation setting decides the method; the response says which
 * was used, so the dialog text before confirming is deliberately neutral. A temporary password is shown once, only
 * in this component's state, and dropped when the dialog closes. Rendered only with MEMBERSHIP_MANAGE and never for
 * the signed-in user (they use Change password). */
export function ResetPasswordButton({ userId, email }: { userId: number; email: string }) {
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [copyFailed, setCopyFailed] = useState(false);

	async function handleConfirm() {
		setBusy(true);
		setError(null);
		setNotice(null);
		try {
			const result = await resetUserPassword(userId);
			setConfirmOpen(false);
			if (result.method === "TEMPORARY_PASSWORD" && result.temporaryPassword) {
				setCopied(false);
				setTemporaryPassword(result.temporaryPassword);
			} else {
				setNotice(`Reset link sent to ${email}`);
			}
		} catch (err) {
			setConfirmOpen(false);
			setError(err instanceof ApiError ? err.message : "Failed to reset the password");
		} finally {
			setBusy(false);
		}
	}

	async function copy() {
		if (!temporaryPassword) return;
		try {
			await navigator.clipboard.writeText(temporaryPassword);
			setCopied(true);
			setCopyFailed(false);
		} catch {
			setCopied(false);
			setCopyFailed(true);
		}
	}

	return (
		<>
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<Typography variant="h6">Password</Typography>
						<Button variant="outlined" onClick={() => setConfirmOpen(true)}>
							Reset password
						</Button>
					</Box>
					{error && <Alert severity="error">{error}</Alert>}
					{notice && <Alert severity="success">{notice}</Alert>}
				</Stack>
			</Paper>

			<ConfirmDialog
				open={confirmOpen}
				title="Reset password?"
				message={`This signs ${email} out on every device and resets their password. Depending on your organisation's settings they either receive an email link to choose a new one, or you get a one-time temporary password to give them.`}
				confirmLabel="Reset password"
				busy={busy}
				onConfirm={handleConfirm}
				onClose={() => setConfirmOpen(false)}
			/>

			<Dialog open={temporaryPassword !== null} onClose={() => setTemporaryPassword(null)} fullWidth maxWidth="xs">
				<DialogTitle>Temporary password</DialogTitle>
				<DialogContent>
					<DialogContentText sx={{ mb: 2 }}>
						Give this to {email}. It is shown only once; the user must change it at next sign-in.
					</DialogContentText>
					<Typography component="code" variant="h6" sx={{ fontFamily: "monospace", wordBreak: "break-all" }} data-testid="temporary-password">
						{temporaryPassword}
					</Typography>
					{copyFailed && (
						<>
							<Alert severity="warning" sx={{ mt: 2 }}>
								Couldn't copy — select the password and copy it manually
							</Alert>
							<TextField
								fullWidth
								size="small"
								sx={{ mt: 2 }}
								value={temporaryPassword ?? ""}
								onFocus={(e) => e.target.select()}
								slotProps={{ htmlInput: { readOnly: true, "aria-label": "Temporary password (select to copy)" } }}
							/>
						</>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
					<Button variant="contained" onClick={() => setTemporaryPassword(null)}>
						Done
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
