import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { PlatformBackButton } from "./PlatformBackButton";

/** The header row of every platform page except the dashboard: back arrow immediately left of the
 * page's level-1 heading, same look as an organisation's Settings section pages (PanelTitle). `adornment`
 * sits right after the title (e.g. a status chip), `actions` are pushed to the right edge, and `subtitle`
 * is a muted line under the row. Back goes to a fixed parent (the dashboard by default), never history. */
export function PlatformPageTitle({
	title,
	backTo = "/platform/dashboard",
	backLabel = "Back to dashboard",
	adornment,
	actions,
	subtitle,
}: {
	title: ReactNode;
	backTo?: string;
	backLabel?: string;
	adornment?: ReactNode;
	actions?: ReactNode;
	subtitle?: ReactNode;
}) {
	return (
		<Box>
			<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", rowGap: 1 }}>
				<Stack direction="row" spacing={0.5} sx={{ alignItems: "center", ml: -1, minWidth: 0 }}>
					<PlatformBackButton to={backTo} label={backLabel} />
					<Typography variant="h6" component="h1" noWrap>
						{title}
					</Typography>
					{adornment && <Box sx={{ pl: 1, display: "flex", alignItems: "center" }}>{adornment}</Box>}
				</Stack>
				{actions && <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>{actions}</Stack>}
			</Stack>
			{subtitle && (
				<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
					{subtitle}
				</Typography>
			)}
		</Box>
	);
}
