import { useEffect, useState } from "react";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import { getCalendarDays, type CalendarNonWorkingDay } from "../api/calendar";
import { formatCalendarDate } from "./LeaveDaysHint";

function isoDate(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The next few weeks' holidays, so staff can tell at a glance which days are leave and which
 * are already days off. Weekly offs are left out - they're the normal week, not news. */
/** `variant="list"` shows one row per holiday (date, then name) for a full-width panel; the default
 * chips suit a narrow dashboard card. */
export function UpcomingDaysOff({ campusId, days = 60, variant = "chips" }: { campusId?: number | null; days?: number; variant?: "chips" | "list" }) {
	const [holidays, setHolidays] = useState<CalendarNonWorkingDay[] | null>(null);

	useEffect(() => {
		const from = new Date();
		const to = new Date();
		to.setDate(to.getDate() + days);
		getCalendarDays(isoDate(from), isoDate(to), campusId)
			.then((response) => setHolidays(response.nonWorkingDays.filter((day) => day.kind === "HOLIDAY")))
			.catch(() => setHolidays(null));
	}, [campusId, days]);

	if (!holidays) return null;
	return (
		<Box>
			<Typography variant={variant === "list" ? "subtitle1" : "subtitle2"} sx={{ fontWeight: 600 }} gutterBottom>
				Upcoming holidays (next {days} days)
			</Typography>
			{holidays.length === 0 ? (
				<Typography variant="body2" color="text.secondary">
					No holidays declared in this period.
				</Typography>
			) : variant === "list" ? (
				<Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
					{holidays.map((day) => (
						<Box
							component="li"
							key={day.date}
							sx={{ display: "flex", gap: 3, py: 1, borderBottom: 1, borderColor: "divider", "&:last-of-type": { borderBottom: 0 } }}
						>
							<Typography variant="body2" sx={{ minWidth: 110, color: "text.secondary" }}>
								{formatCalendarDate(day.date)}
							</Typography>
							<Typography variant="body2">{day.label}</Typography>
						</Box>
					))}
				</Box>
			) : (
				<Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
					{holidays.map((day) => (
						<Chip key={day.date} size="small" variant="outlined" label={`${formatCalendarDate(day.date)} · ${day.label}`} />
					))}
				</Box>
			)}
		</Box>
	);
}
