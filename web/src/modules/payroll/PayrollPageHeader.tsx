import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";

/** Back arrow and title for a page opened from Payroll, with optional controls at the right end. */
export function PayrollPageHeader({ title, backTo = "/payroll", backLabel = "Back to payroll", children }: { title: string; backTo?: string; backLabel?: string; children?: ReactNode }) {
	const navigate = useNavigate();
	return (
		<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
			<Tooltip title={backLabel}>
				<IconButton onClick={() => navigate(backTo)} aria-label={backLabel} sx={{ ml: -1 }}>
					<ArrowBackIcon />
				</IconButton>
			</Tooltip>
			<Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
				{title}
			</Typography>
			{children}
		</Stack>
	);
}
