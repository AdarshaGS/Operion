import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { listUncoveredSlots } from "../../api/timetable";
import { useCan } from "../../auth/useCan";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { resolveTab, type AcademicsGroup } from "./academicsTabs";
import { ConflictsPanel } from "./ConflictsPanel";
import { GradeLevelsPanel } from "./GradeLevelsPanel";
import { PeriodsPanel } from "./PeriodsPanel";
import { RoomsPanel } from "./RoomsPanel";
import { SchoolClassesPanel } from "./SchoolClassesPanel";
import { SectionScopedPicker } from "./SectionScopedPicker";
import { SectionTimetablePanel } from "./SectionTimetablePanel";
import { SubjectsPanel } from "./SubjectsPanel";
import { SubstitutionsPanel } from "./SubstitutionsPanel";
import { UncoveredPeriodsPanel } from "./UncoveredPeriodsPanel";

const MORE_TABS = [
	{ key: "gradeLevels", label: "Grade levels" },
	{ key: "subjects", label: "Subject catalogue" },
	{ key: "periods", label: "School day & periods" },
	{ key: "rooms", label: "Rooms" },
] as const;

function isoDate(offsetDays: number): string {
	const date = new Date();
	date.setDate(date.getDate() + offsetDays);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** How many periods today/tomorrow still lack cover - the badge on "Needs cover". Null until loaded or when unavailable. */
function useUncoveredCount(enabled: boolean) {
	const campusId = useSelectedCampusId();
	const [count, setCount] = useState<number | null>(null);

	useEffect(() => {
		if (!enabled) return;
		let cancelled = false;
		listUncoveredSlots({ from: isoDate(0), to: isoDate(1), campusId, uncoveredOnly: true })
			.then((slots) => !cancelled && setCount(slots.length))
			.catch(() => !cancelled && setCount(null));
		return () => {
			cancelled = true;
		};
	}, [enabled, campusId]);

	return enabled ? count : null;
}

/** Academics: Classes (default) / Timetable (+ cover) / More (grade levels, subjects, school day, rooms). The active
 * tab lives in ?tab= so other screens (e.g. a leave's "Assign cover") can deep-link to one; the pre-restructure
 * tab keys are redirected by resolveTab. */
export function AcademicsPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const canViewTimetable = useCan("TIMETABLE_VIEW");
	const { tab, group, redirect } = resolveTab(searchParams, canViewTimetable);
	const uncoveredCount = useUncoveredCount(canViewTimetable);

	useEffect(() => {
		if (redirect) setSearchParams(redirect, { replace: true });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [searchParams, canViewTimetable]);

	const coverView = searchParams.get("cover") === "substitutions" || !canViewTimetable ? "substitutions" : "uncovered";

	function selectGroup(next: AcademicsGroup) {
		setSearchParams({ tab: next === "classes" ? "classes" : next === "timetable" ? "timetable" : "gradeLevels" });
	}

	return (
		<Stack spacing={3}>
			<Tabs value={group} onChange={(_, value: AcademicsGroup) => selectGroup(value)}>
				<Tab label="Classes" value="classes" />
				<Tab label="Timetable" value="timetable" />
				<Tab label="More" value="more" icon={<MoreVertIcon fontSize="small" />} iconPosition="end" />
			</Tabs>

			{group === "classes" && <SchoolClassesPanel />}

			{group === "timetable" && (
				<Stack spacing={2}>
					<ToggleButtonGroup
						exclusive
						size="small"
						aria-label="Timetable or cover"
						value={tab}
						onChange={(_, value: string | null) => value && setSearchParams({ tab: value })}
						sx={{ alignSelf: "flex-start" }}
					>
						<ToggleButton value="timetable">Timetable</ToggleButton>
						<ToggleButton value="cover">Cover</ToggleButton>
						{canViewTimetable && <ToggleButton value="conflicts">Conflicts</ToggleButton>}
					</ToggleButtonGroup>

					{tab === "timetable" && (
						<SectionScopedPicker noun="its timetable" render={(sectionId, classId) => <SectionTimetablePanel sectionId={sectionId} classId={classId} />} />
					)}

					{tab === "conflicts" && canViewTimetable && <ConflictsPanel />}

					{tab === "cover" && (
						<Stack spacing={2}>
							<Tabs value={coverView} onChange={(_, value: string) => setSearchParams({ tab: "cover", cover: value })}>
								{canViewTimetable && <Tab label={uncoveredCount === null ? "Needs cover" : `Needs cover (${uncoveredCount})`} value="uncovered" />}
								<Tab label="Substitutions" value="substitutions" />
							</Tabs>
							{coverView === "uncovered" && <UncoveredPeriodsPanel />}
							{coverView === "substitutions" && <SubstitutionsPanel />}
						</Stack>
					)}
				</Stack>
			)}

			{group === "more" && (
				<Stack spacing={2}>
					<Tabs value={tab} onChange={(_, value: string) => setSearchParams({ tab: value })}>
						{MORE_TABS.map((t) => (
							<Tab key={t.key} label={t.label} value={t.key} />
						))}
					</Tabs>
					{tab === "gradeLevels" && <GradeLevelsPanel />}
					{tab === "subjects" && <SubjectsPanel />}
					{tab === "periods" && <PeriodsPanel />}
					{tab === "rooms" && <RoomsPanel />}
				</Stack>
			)}
		</Stack>
	);
}
