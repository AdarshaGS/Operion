import { useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { useAuth } from "../../auth/AuthContext";
import { useCan } from "../../auth/useCan";
import { careersPath, careersUrl } from "../../careers/careersUrl";
import { JobApplicationsPanel } from "./JobApplicationsPanel";
import { LeaveBalancesPanel } from "./LeaveBalancesPanel";
import { LeaveRequestsInboxPanel } from "./LeaveRequestsInboxPanel";
import { LeaveTypesPanel } from "./LeaveTypesPanel";
import { StaffProfilesPanel } from "./StaffProfilesPanel";

type HrTab = "staff" | "leave" | "balances" | "recruitment" | "settings";

export function HrPage() {
	const { session } = useAuth();
	const [searchParams, setSearchParams] = useSearchParams();
	// Approving an application hires the applicant, so the staff roster has to reload.
	const [staffVersion, setStaffVersion] = useState(0);
	const [pendingLeave, setPendingLeave] = useState(0);
	const [toolbarContainer, setToolbarContainer] = useState<HTMLElement | null>(null);
	const [copied, setCopied] = useState(false);
	// Staff, leave and HR settings are all served under HR_VIEW (which the page itself needs); the applications list needs HR_RECRUITMENT_MANAGE.
	const canRecruit = useCan("HR_RECRUITMENT_MANAGE");

	const requested = searchParams.get("tab");
	const tab: HrTab = requested === "leave" || requested === "balances" || requested === "settings" || (requested === "recruitment" && canRecruit) ? requested : "staff";

	const slug = session?.organisationSlug;
	const url = careersUrl(slug);

	function copyUrl() {
		void navigator.clipboard?.writeText(url).then(() => setCopied(true));
	}

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
				<Tabs value={tab} onChange={(_event, value: HrTab) => setSearchParams(value === "staff" ? {} : { tab: value })}>
					<Tab value="staff" label="Staff" />
					<Tab
						value="leave"
						label={
							<Badge color="primary" badgeContent={pendingLeave} sx={{ "& .MuiBadge-badge": { right: -14 } }}>
								Leave requests
							</Badge>
						}
						aria-label={pendingLeave > 0 ? `Leave requests (${pendingLeave} pending)` : "Leave requests"}
					/>
					<Tab value="balances" label="Leave balances" />
					{canRecruit && <Tab value="recruitment" label="Recruitment" />}
					<Tab value="settings" label="HR settings" />
				</Tabs>
				{/* The open tab's search, filters and menu go here, at the right end of the tab row. */}
				<Box ref={setToolbarContainer} sx={{ ml: "auto" }} />
			</Box>

			{tab === "staff" && <StaffProfilesPanel key={staffVersion} toolbarContainer={toolbarContainer} />}
			{/* Kept mounted so the badge count stays current while another tab is open. */}
			<Box sx={{ display: tab === "leave" ? "block" : "none" }}>
				<LeaveRequestsInboxPanel onPendingCount={setPendingLeave} />
			</Box>
			{tab === "balances" && <LeaveBalancesPanel toolbarContainer={toolbarContainer} />}
			{tab === "recruitment" && canRecruit && (
				<Stack spacing={2}>
					<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
						<Typography variant="body2" color="text.secondary">
							Candidates apply on your careers page
						</Typography>
						<Typography variant="body2" sx={{ fontFamily: "monospace" }}>
							{url}
						</Typography>
						<Button size="small" startIcon={<ContentCopyIcon />} onClick={copyUrl}>
							{copied ? "Copied" : "Copy"}
						</Button>
						<Button size="small" component={RouterLink} to={careersPath(slug)} target="_blank" rel="noopener noreferrer">
							Open
						</Button>
					</Box>
					<JobApplicationsPanel onHired={() => setStaffVersion((v) => v + 1)} />
				</Stack>
			)}
			{tab === "settings" && <LeaveTypesPanel />}
		</Stack>
	);
}
