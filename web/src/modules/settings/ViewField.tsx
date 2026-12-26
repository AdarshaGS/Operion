import type { ReactNode } from "react";
import Grid from "@mui/material/Grid";
import Typography from "@mui/material/Typography";

/** Read-only label-over-value cell for the settings view pages; empty values show an em dash. */
export function ViewField({ label, value, size = { xs: 12, sm: 6 } }: { label: string; value: ReactNode; size?: { xs: number; sm?: number; md?: number } }) {
	return (
		<Grid size={size}>
			<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
				{label}
			</Typography>
			<Typography variant="body1" component="div" sx={{ wordBreak: "break-word" }}>
				{value || "—"}
			</Typography>
		</Grid>
	);
}
