import { useState } from "react";
import { useNavigate } from "react-router-dom";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { useCan } from "../../auth/useCan";

const PAGES = [
	{ label: "Salary components", path: "/payroll/components" },
	{ label: "Loans", path: "/payroll/loans" },
	{ label: "Statutory", path: "/payroll/statutory" },
	{ label: "Reports", path: "/payroll/reports" },
];

/** Everything in Payroll other than the runs themselves; each entry opens its own page. */
export function PayrollMenu({ onBulkSetup }: { onBulkSetup: () => void }) {
	const navigate = useNavigate();
	const canManage = useCan("PAYROLL_MANAGE");
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);

	return (
		<>
			<Tooltip title="More payroll options">
				<IconButton aria-label="More payroll options" aria-haspopup="menu" onClick={(e) => setAnchor(e.currentTarget)}>
					<MoreVertIcon />
				</IconButton>
			</Tooltip>
			<Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
				{canManage && <MenuItem onClick={onBulkSetup}>Set up for multiple staff</MenuItem>}
				{canManage && <MenuItem onClick={() => navigate("/payroll/raise-salaries")}>Raise salaries</MenuItem>}
				{PAGES.map((page) => (
					<MenuItem key={page.path} onClick={() => navigate(page.path)}>
						{page.label}
					</MenuItem>
				))}
			</Menu>
		</>
	);
}
