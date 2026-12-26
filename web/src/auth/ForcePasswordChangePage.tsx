import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { changePassword } from "../api/auth";
import { ApiError } from "../api/client";
import { Wordmark } from "../branding/Wordmark";
import { PasswordField } from "../components/PasswordField";
import { colors } from "../theme";
import { useAuth } from "./AuthContext";

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72;

/** First sign-in with an admin-set temporary password: the only page such a login may use. */
export function ForcePasswordChangePage() {
	const { mustChangePassword, permissionsLoaded, refreshAuth, logout } = useAuth();
	const navigate = useNavigate();
	const [currentPassword, setCurrentPassword] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	if (!permissionsLoaded) return null;
	if (!mustChangePassword && !submitting) return <Navigate to="/" replace />;

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		if (newPassword.length < MIN_PASSWORD || newPassword.length > MAX_PASSWORD) {
			setError(`The new password must be between ${MIN_PASSWORD} and ${MAX_PASSWORD} characters`);
			return;
		}
		if (newPassword !== confirmPassword) {
			setError("The new passwords do not match");
			return;
		}
		if (newPassword === currentPassword) {
			setError("Choose a new password different from the temporary one");
			return;
		}
		setSubmitting(true);
		try {
			await changePassword({ currentPassword, newPassword });
			await refreshAuth();
			navigate("/", { replace: true });
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to change password");
			setSubmitting(false);
		}
	}

	return (
		<Box sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: colors.paper, p: 2 }}>
			<Paper variant="outlined" sx={{ p: 4, width: "100%", maxWidth: 420, borderColor: colors.rule }}>
				<Stack spacing={2} component="form" onSubmit={handleSubmit}>
					<Wordmark tagline="School Administration" />
					<Typography variant="h5">Choose a new password</Typography>
					<Typography variant="body2" color="text.secondary">
						Your login was created with a temporary password. Choose your own password to continue.
					</Typography>
					{error && <Alert severity="error">{error}</Alert>}
					<PasswordField label="Temporary password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoFocus autoComplete="current-password" fullWidth />
					<PasswordField label="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required autoComplete="new-password" fullWidth />
					<PasswordField label="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" fullWidth />
					<Button type="submit" variant="contained" disabled={submitting}>
						Change password
					</Button>
					<Link component="button" type="button" variant="body2" onClick={() => void logout()} sx={{ alignSelf: "center" }}>
						Sign out
					</Link>
				</Stack>
			</Paper>
		</Box>
	);
}
