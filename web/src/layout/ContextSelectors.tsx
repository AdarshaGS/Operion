import { useEffect, useMemo, useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ApartmentIcon from "@mui/icons-material/Apartment";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import { listAcademicYears, type AcademicYearResponse } from "../api/academicYears";
import { listCampuses, type CampusResponse } from "../api/campuses";
import { TopbarPill } from "./TopbarParts";
import {
	activeAcademicYears,
	onAcademicYearsChanged,
	readStoredAcademicYear,
	resolveAcademicYearSelection,
	setSelectedAcademicYearId,
	writeStoredAcademicYear,
} from "./selectedAcademicYear";
import { formatSelectedDate, setSelectedDate, todayIso, useSelectedDate } from "./selectedDate";
import { readStoredCampus, resolveCampusSelection, setSelectedCampusId, writeStoredCampus } from "./selectedCampus";

/** The working-date pill: shows the picked day (today on every fresh load) and lets the user pick another one.
 * Day-based screens such as Attendance read it through useSelectedDate(). */
function DatePill() {
	const date = useSelectedDate();
	const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
	const today = todayIso();
	return (
		<>
			<TopbarPill
				label={formatSelectedDate(date)}
				ariaLabel="Date"
				hideLabelOnPhone={false}
				chevron={false}
				onClick={(event) => setAnchorEl(event.currentTarget)}
			/>
			<Popover
				open={anchorEl !== null}
				anchorEl={anchorEl}
				onClose={() => setAnchorEl(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				<Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: "center" }}>
					<TextField
						size="small"
						type="date"
						value={date}
						onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
						slotProps={{ htmlInput: { "aria-label": "Pick a date" } }}
					/>
					<Button
						size="small"
						disabled={date === today}
						onClick={() => {
							setSelectedDate(today);
							setAnchorEl(null);
						}}
					>
						Today
					</Button>
				</Stack>
			</Popover>
		</>
	);
}

interface PillSelectProps {
	icon: ReactNode;
	label: string;
	options: { id: number; label: string }[];
	selectedId: number | null;
	onSelect: (id: number) => void;
	/** When set (and there is more than one option), a leading entry with this label selects "none" (selectedId null). */
	allLabel?: string;
	onSelectAll?: () => void;
	/** The small down arrow at the end of the pill; it opens the list on click either way. */
	chevron?: boolean;
}

function PillSelect({ icon, label, options, selectedId, onSelect, allLabel, onSelectAll, chevron = true }: PillSelectProps) {
	const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
	const selected = options.find((option) => option.id === selectedId);

	if (options.length === 0) {
		return null;
	}

	const showAll = allLabel !== undefined && options.length > 1;

	return (
		<>
			<TopbarPill icon={icon} label={selected?.label ?? (showAll && selectedId === null ? allLabel : label)} ariaLabel={label} chevron={chevron} onClick={(event) => setAnchorEl(event.currentTarget)} />
			<Menu anchorEl={anchorEl} open={anchorEl !== null} onClose={() => setAnchorEl(null)}>
				{showAll && (
					<MenuItem
						selected={selectedId === null}
						onClick={() => {
							onSelectAll?.();
							setAnchorEl(null);
						}}
					>
						{allLabel}
					</MenuItem>
				)}
				{options.map((option) => (
					<MenuItem
						key={option.id}
						selected={option.id === selectedId}
						onClick={() => {
							onSelect(option.id);
							setAnchorEl(null);
						}}
					>
						{option.label}
					</MenuItem>
				))}
			</Menu>
		</>
	);
}

/** Campus and Academic Year context pickers in the top bar. The campus choice is shared via
 * selectedCampus.ts (class lists filter by it; "All campuses" - the first entry, only offered when
 * there is more than one campus - turns the filter off); the year choice is shared the same way via
 * selectedAcademicYear.ts (the Academics class lists filter by it).
 * Selection persists per-browser only. */
export function ContextSelectors({ search }: { search?: ReactNode }) {
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [academicYears, setAcademicYears] = useState<AcademicYearResponse[]>([]);
	const [campusId, setCampusId] = useState<number | null>(null);
	const [academicYearId, setAcademicYearId] = useState<number | null>(null);

	useEffect(() => {
		listCampuses()
			.then((result) => {
				setCampuses(result);
				const resolved = resolveCampusSelection(readStoredCampus(), result.map((c) => c.id));
				setCampusId(resolved);
				setSelectedCampusId(resolved);
				// Stored once resolved, so a stale id is replaced and the next load starts on the right campus.
				writeStoredCampus(resolved);
			})
			.catch(() => {});
	}, []);

	useEffect(() => {
		let latest = 0;
		function loadYears() {
			const mine = ++latest;
			listAcademicYears()
				.then((result) => {
					// A reload may overtake the first load; only the newest list counts.
					if (mine !== latest) return;
					const active = activeAcademicYears(result);
					setAcademicYears(active);
					const resolved = resolveAcademicYearSelection(readStoredAcademicYear(), active);
					setAcademicYearId(resolved);
					setSelectedAcademicYearId(resolved);
					if (resolved !== null) writeStoredAcademicYear(resolved);
				})
				.catch(() => {});
		}
		loadYears();
		return onAcademicYearsChanged(loadYears);
	}, []);

	const campusOptions = useMemo(() => campuses.map((c) => ({ id: c.id, label: c.name })), [campuses]);
	const academicYearOptions = useMemo(() => academicYears.map((y) => ({ id: y.id, label: y.name })), [academicYears]);

	// Order mirrors the target layout: campus, then the (stretching) search, then year and the working date.
	return (
		<>
			<PillSelect
				icon={<ApartmentIcon />}
				label="Campus"
				options={campusOptions}
				selectedId={campusId}
				onSelect={(id) => {
					setCampusId(id);
					setSelectedCampusId(id);
					writeStoredCampus(id);
				}}
				allLabel="All campuses"
				onSelectAll={() => {
					setCampusId(null);
					setSelectedCampusId(null);
					writeStoredCampus(null);
				}}
			/>
			{search ?? <Box sx={{ flexGrow: 1 }} />}
			<PillSelect
				// Phones hide the label, so the icon stays there; wider screens show just the year.
				icon={<CalendarMonthIcon sx={{ display: { sm: "none" } }} />}
				label="Academic year"
				chevron={false}
				options={academicYearOptions}
				selectedId={academicYearId}
				onSelect={(id) => {
					setAcademicYearId(id);
					setSelectedAcademicYearId(id);
					writeStoredAcademicYear(id);
				}}
			/>
			<DatePill />
		</>
	);
}
