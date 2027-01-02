import { useState } from "react";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import MoreVertIcon from "@mui/icons-material/MoreVert";

interface Props {
	/** What a screen reader calls the button. */
	label: string;
	actions: { label: string; onClick: () => void }[];
	disabled?: boolean;
}

/** The ⋮ button of a page or section, with its actions in a menu. */
export function MoreMenu({ label, actions, disabled }: Props) {
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	return (
		<>
			<IconButton size="small" aria-label={label} aria-haspopup="menu" disabled={disabled} onClick={(e) => setAnchor(e.currentTarget)}>
				<MoreVertIcon />
			</IconButton>
			<Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
				{actions.map((action) => (
					<MenuItem
						key={action.label}
						onClick={() => {
							setAnchor(null);
							action.onClick();
						}}
					>
						{action.label}
					</MenuItem>
				))}
			</Menu>
		</>
	);
}
