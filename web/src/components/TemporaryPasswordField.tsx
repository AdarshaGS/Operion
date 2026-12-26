import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import RefreshIcon from "@mui/icons-material/Refresh";
import { generateTemporaryPassword } from "../auth/generateTemporaryPassword";

export const TEMP_PASSWORD_CAPTION = "They'll be asked to choose their own password the first time they sign in.";

/** Visible (plain-text) temporary password for a new login: pre-filled by the caller, editable,
 * with Copy and Regenerate. No confirm field - the value is on screen. */
export function TemporaryPasswordField({
	value,
	onChange,
	disabled,
}: {
	value: string;
	onChange: (value: string) => void;
	disabled?: boolean;
}) {
	return (
		<TextField
			label="Temporary password"
			value={value}
			onChange={(e) => onChange(e.target.value)}
			required
			fullWidth
			disabled={disabled}
			helperText={`8-72 characters. ${TEMP_PASSWORD_CAPTION}`}
			slotProps={{
				htmlInput: { autoComplete: "off", spellCheck: false },
				input: {
					endAdornment: (
						<InputAdornment position="end">
							<Tooltip title="Copy">
								<span>
									<IconButton aria-label="Copy password" size="small" disabled={disabled} onClick={() => void navigator.clipboard.writeText(value)}>
										<ContentCopyIcon fontSize="small" />
									</IconButton>
								</span>
							</Tooltip>
							<Tooltip title="Regenerate">
								<span>
									<IconButton aria-label="Regenerate password" size="small" disabled={disabled} onClick={() => onChange(generateTemporaryPassword())}>
										<RefreshIcon fontSize="small" />
									</IconButton>
								</span>
							</Tooltip>
						</InputAdornment>
					),
				},
			}}
		/>
	);
}

/** Shown once after the login is created, so HR can pass the password on. */
export function TemporaryPasswordNotice({ password }: { password: string }) {
	return (
		<Box sx={{ mt: 1 }}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Box component="code" data-testid="issued-temporary-password" sx={{ fontFamily: "monospace", fontSize: 16 }}>
					{password}
				</Box>
				<Button size="small" color="inherit" startIcon={<ContentCopyIcon fontSize="small" />} onClick={() => void navigator.clipboard.writeText(password)}>
					Copy
				</Button>
			</Box>
			Share this with them; they'll set their own password on first sign-in.
		</Box>
	);
}
