import { useNavigate } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";

/** Back arrow shown left of the title of every platform page (see PlatformPageTitle). Goes to a fixed parent
 * (the dashboard by default) rather than history, so it behaves the same when a page is opened directly. */
export function PlatformBackButton({ to = "/platform/dashboard", label = "Back to dashboard" }: { to?: string; label?: string }) {
	const navigate = useNavigate();
	return (
		<Tooltip title={label}>
			<IconButton onClick={() => navigate(to)} aria-label={label} sx={{ flexShrink: 0 }}>
				<ArrowBackIcon />
			</IconButton>
		</Tooltip>
	);
}
