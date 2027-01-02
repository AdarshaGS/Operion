import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

/** An "i" button beside a heading that shows a note on hover, focus or tap. */
export function InfoNote({ note }: { note: string }) {
	return (
		<Tooltip title={note} enterTouchDelay={0} leaveTouchDelay={6000}>
			<IconButton size="small" color="info" aria-label={note}>
				<InfoOutlinedIcon fontSize="small" />
			</IconButton>
		</Tooltip>
	);
}
