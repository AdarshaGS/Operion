import Skeleton from "@mui/material/Skeleton";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import HourglassTopIcon from "@mui/icons-material/HourglassTop";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import type { CycleOverview } from "../../api/performance";
import { StatCard, StatGrid } from "../../components/DashboardKit";
import { formatPercent } from "./reviewFormat";

/** The selected cycle's four totals, shown above the tab row; placeholders of the same height while they load. */
export function CycleSummaryCards({ overview }: { overview: CycleOverview | null }) {
	if (!overview) {
		return (
			<StatGrid columns={4}>
				{[0, 1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={96} />)}
			</StatGrid>
		);
	}
	const { summary, cycle } = overview;
	const completion = summary.totalStaff === 0 ? null : Math.round((summary.completed / summary.totalStaff) * 100);
	const closed = cycle.status === "CLOSED";

	return (
		<StatGrid columns={4}>
			<StatCard dense icon={<GroupsOutlinedIcon fontSize="medium" />} tint="violet" label="Total staff" value={summary.totalStaff} chip="in this cycle" />
			<StatCard dense icon={<HourglassTopIcon fontSize="medium" />} tint="orange" label="Pending reviews" value={summary.pending}
				chip={summary.pending === 0 ? "all caught up" : closed ? "closed without a review" : "awaiting a manager rating"} chipTone={summary.pending > 0 ? "warn" : "good"} />
			<StatCard dense icon={<CheckCircleOutlinedIcon fontSize="medium" />} tint="green" label="Completed reviews" value={summary.completed}
				chip={completion === null ? undefined : `${completion}% of staff${closed ? " · finalized" : ""}`} chipTone={completion === 100 ? "good" : "neutral"} />
			<StatCard dense icon={<TrendingUpIcon fontSize="medium" />} tint="blue" label="Average performance"
				value={summary.averageScore === null ? "—" : formatPercent(summary.averageScore)}
				chip={summary.scoredCount === 0 ? "no scored reviews yet" : `${summary.scoredCount} scored review${summary.scoredCount === 1 ? "" : "s"}`} />
		</StatGrid>
	);
}
