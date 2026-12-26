import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import BarChartIcon from "@mui/icons-material/BarChart";
import GroupsIcon from "@mui/icons-material/Groups";
import ScheduleIcon from "@mui/icons-material/Schedule";
import { getPeriodAttendanceMode } from "../../api/attendance";
import { useAuth } from "../../auth/AuthContext";
import { colors } from "../../theme";
import { AttendanceOverviewPanel, type RegisterTarget } from "./AttendanceOverviewPanel";
import { StaffAttendancePanel } from "./StaffAttendancePanel";
import { PeriodAttendancePanel } from "./PeriodAttendancePanel";

/** Attendance landing page - an Overview of the day across every class and staff attendance, each shown only to callers
 * who may view it. Overview rows open that section's register on its own page (/attendance/register/:sectionId). */
export function AttendancePage() {
	const navigate = useNavigate();
	const { hasPermission, permissionsLoaded } = useAuth();
	// Until permissions load, show every tab - the backend enforces access either way.
	const showClass = !permissionsLoaded || hasPermission("ATTENDANCE_VIEW");
	const showStaff = !permissionsLoaded || hasPermission("STAFF_ATTENDANCE_VIEW");
	const [tab, setTab] = useState<"overview" | "period" | "staff">("overview");
	const [periodMode, setPeriodMode] = useState(false);
	useEffect(() => {
		getPeriodAttendanceMode()
			.then((m) => setPeriodMode(m.enabled))
			.catch(() => setPeriodMode(false));
	}, []);
	const active = !showClass && tab !== "staff" ? "staff" : !showStaff && tab === "staff" ? "overview" : tab === "period" && !periodMode ? "overview" : tab;

	function openRegister(target: RegisterTarget) {
		navigate(`/attendance/register/${target.sectionId}?date=${target.date}`, { state: { label: target.label } });
	}

	return (
		<Stack spacing={3}>
			<Tabs value={active} onChange={(_, value) => setTab(value)} sx={{ borderBottom: `1px solid ${colors.rule}` }}>
				{showClass && <Tab value="overview" label="Overview" icon={<BarChartIcon fontSize="small" />} iconPosition="start" />}
				{showClass && periodMode && <Tab value="period" label="Period attendance" icon={<ScheduleIcon fontSize="small" />} iconPosition="start" />}
				{showStaff && <Tab value="staff" label="Staff attendance" icon={<GroupsIcon fontSize="small" />} iconPosition="start" />}
			</Tabs>
			{active === "overview" && <AttendanceOverviewPanel onOpenRegister={openRegister} onMarkAttendance={() => navigate("/attendance/mark")} />}
			{active === "period" && <PeriodAttendancePanel />}
			{active === "staff" && <StaffAttendancePanel />}
		</Stack>
	);
}
