import { type SyntheticEvent, useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { getMyScorecard } from "../../api/performance";
import { useAuth } from "../../auth/AuthContext";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { useSelectedDate } from "../../layout/selectedDate";
import { defaultFrom, isoDate } from "../performance/kpiFormat";
import { MyPerformancePanel } from "../performance/MyPerformancePanel";
import { AnswerSheetsPanel } from "./AnswerSheetsPanel";
import { DiaryPanel } from "./DiaryPanel";
import { HomeworkPanel } from "./HomeworkPanel";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { LearningOverviewPanel } from "./LearningOverviewPanel";
import { LessonPlansPanel } from "./LessonPlansPanel";
import { MaterialsPanel } from "./MaterialsPanel";
import { QuizzesPanel } from "./QuizzesPanel";
import { TabActions } from "./TabActions";
import { TabActionsSlot } from "./tabActionsSlot";
import { SyllabusPanel, type Selection } from "./SyllabusPanel";
import { filterByTopBar } from "./topBarFilter";
import { useLearningScope } from "./useLearningScope";

type LearningTab = "overview" | "homework" | "diary" | "syllabus" | "quizzes" | "materials" | "lesson-plans" | "answer-sheets" | "leaderboards" | "my-performance";

/** Homework, quizzes, materials, lesson plans, answer sheets and leaderboards. Mounted both in the
 * admin shell (/learning) and the teacher portal (/portal/teaching) - the API scopes each caller. */
export function LearningPage() {
	const navigate = useNavigate();
	// Only the teacher-portal mount is a sub-page (its parent is the teacher dashboard); /learning is a top-level sidebar page.
	const inTeacherPortal = useLocation().pathname.startsWith("/portal/teaching");
	// The picked tab lives in the address, so Back and refresh return to it. Without one the default depends on the scope.
	const [searchParams, setSearchParams] = useSearchParams();
	const pickedTab = searchParams.get("tab") as LearningTab | null;
	const setPickedTab = (next: LearningTab) => setSearchParams({ tab: next }, { replace: true });
	const [syllabusTarget, setSyllabusTarget] = useState<Selection | null>(null);
	const { scope: fullScope, error } = useLearningScope();
	// The teacher portal has no top-bar pickers, so a stored campus or year must not hide anything there.
	const selectedCampusId = useSelectedCampusId();
	const campusId = inTeacherPortal ? null : selectedCampusId;
	const selectedAcademicYearId = useSelectedAcademicYearId();
	const academicYearId = inTeacherPortal ? null : selectedAcademicYearId;
	const selectedDate = useSelectedDate();
	const topBarDate = inTeacherPortal ? undefined : selectedDate;
	const scope = useMemo(() => (fullScope ? { ...fullScope, sections: filterByTopBar(fullScope.sections, { campusId, academicYearId }) } : null), [fullScope, campusId, academicYearId]);
	const { isModuleEnabled } = useAuth();
	// Teachers see this tab only when their organisation has switched teacher self-view on; any refusal just hides it.
	const [hasMyPerformance, setHasMyPerformance] = useState(false);
	const [tabsRoot, setTabsRoot] = useState<HTMLDivElement | null>(null);
	const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
	const [performanceFrom, setPerformanceFrom] = useState(defaultFrom);
	const [performanceTo, setPerformanceTo] = useState(() => isoDate(new Date()));

	useEffect(() => {
		if (!isModuleEnabled("PERFORMANCE")) {
			setHasMyPerformance(false);
			return;
		}
		const today = isoDate(new Date());
		getMyScorecard(today, today)
			.then(() => setHasMyPerformance(true))
			.catch(() => setHasMyPerformance(false));
	}, [isModuleEnabled]);

	// A tab's own controls share its row and can take room from the tabs (also when they load later), so keep the picked tab in view.
	useEffect(() => {
		const scroller = tabsRoot?.querySelector(".MuiTabs-scroller");
		if (!tabsRoot || !scroller || typeof ResizeObserver === "undefined") return;
		let timer: ReturnType<typeof setTimeout>;
		const observer = new ResizeObserver(() => {
			clearTimeout(timer);
			// MUI animates its own scroll for 300ms after a click and would undo an earlier one.
			timer = setTimeout(() => tabsRoot.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" }), 350);
		});
		observer.observe(scroller);
		return () => {
			clearTimeout(timer);
			observer.disconnect();
		};
	}, [tabsRoot]);

	function handleChange(_event: SyntheticEvent, value: LearningTab) {
		setPickedTab(value);
		if (value === "syllabus") setSyllabusTarget(null);
	}

	if (error) {
		return <Alert severity="error">{error}</Alert>;
	}
	if (!scope) {
		return <CircularProgress />;
	}

	const offered: Record<LearningTab, boolean> = {
		overview: scope.overviewVisible,
		homework: true,
		diary: true,
		syllabus: true,
		quizzes: scope.quizzesEnabled,
		materials: true,
		"lesson-plans": true,
		"answer-sheets": true,
		leaderboards: scope.leaderboardsEnabled,
		"my-performance": hasMyPerformance,
	};
	const defaultTab: LearningTab = scope.overviewVisible ? "overview" : "homework";
	const tab: LearningTab = pickedTab && offered[pickedTab] === true ? pickedTab : defaultTab;
	const filterKey = `${campusId ?? "all"}:${academicYearId ?? "all"}`;

	return (
		<Stack spacing={2}>
			{inTeacherPortal && (
				<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
					<Tooltip title="Back to teacher dashboard">
						<IconButton onClick={() => navigate("/portal/teacher")} aria-label="Back to teacher dashboard" sx={{ ml: -1 }}>
							<ArrowBackIcon />
						</IconButton>
					</Tooltip>
					<Typography variant="h4" component="h1">
						Teaching
					</Typography>
				</Stack>
			)}
			<Box sx={{ borderBottom: 1, borderColor: "divider", display: "flex", minHeight: 57, flexWrap: { xs: "wrap", lg: "nowrap" }, alignItems: "center", justifyContent: "space-between", columnGap: 2 }}>
				<Tabs ref={setTabsRoot} value={tab} onChange={handleChange} variant="scrollable" scrollButtons="auto" sx={{ minWidth: 0, alignSelf: "flex-end" }}>
					{scope.overviewVisible && <Tab label="Overview" value="overview" />}
					<Tab label="Homework" value="homework" />
					<Tab label="Diary" value="diary" />
					<Tab label="Syllabus" value="syllabus" />
					{scope.quizzesEnabled && <Tab label="Quizzes" value="quizzes" />}
					<Tab label="Materials" value="materials" />
					<Tab label="Lesson plans" value="lesson-plans" />
					<Tab label="Answer sheets" value="answer-sheets" />
					{scope.leaderboardsEnabled && <Tab label="Leaderboards" value="leaderboards" />}
					{hasMyPerformance && <Tab label="My performance" value="my-performance" />}
				</Tabs>
				<Box ref={setActionsSlot} sx={{ ml: "auto", flexShrink: { lg: 0 } }} />
			</Box>
			<TabActionsSlot.Provider value={actionsSlot}>
				{/* The key remounts a panel when the campus or academic year changes, which clears any section or class pick that no longer applies. */}
				{tab === "overview" && (
					<LearningOverviewPanel
						key={filterKey}
						scope={scope}
						campusId={campusId}
						academicYearId={academicYearId}
						onOpenLessonPlans={() => setPickedTab("lesson-plans")}
						onOpenSyllabus={(selection) => {
							setSyllabusTarget(selection);
							setPickedTab("syllabus");
						}}
					/>
				)}
				{tab === "homework" && <HomeworkPanel key={filterKey} scope={scope} campusId={campusId} academicYearId={academicYearId} />}
				{tab === "diary" && <DiaryPanel key={filterKey} scope={scope} topBarDate={topBarDate} />}
				{tab === "syllabus" && <SyllabusPanel key={`${filterKey}:${syllabusTarget?.classId ?? ""}:${syllabusTarget?.subjectId ?? ""}`} scope={scope} campusId={campusId} academicYearId={academicYearId} initial={syllabusTarget} />}
				{tab === "quizzes" && scope.quizzesEnabled && <QuizzesPanel key={filterKey} scope={scope} campusId={campusId} academicYearId={academicYearId} />}
				{tab === "materials" && <MaterialsPanel key={filterKey} scope={scope} campusId={campusId} academicYearId={academicYearId} />}
				{tab === "lesson-plans" && <LessonPlansPanel key={filterKey} scope={scope} campusId={campusId} academicYearId={academicYearId} date={topBarDate} />}
				{tab === "answer-sheets" && <AnswerSheetsPanel key={filterKey} scope={scope} campusId={campusId} academicYearId={academicYearId} />}
				{tab === "leaderboards" && scope.leaderboardsEnabled && <LeaderboardPanel key={filterKey} scope={scope} />}
				{tab === "my-performance" && (
					<>
						<TabActions>
							<TextField label="From" type="date" size="small" value={performanceFrom} onChange={(e) => setPerformanceFrom(e.target.value)} sx={{ width: 155 }} slotProps={{ inputLabel: { shrink: true } }} />
							<TextField label="To" type="date" size="small" value={performanceTo} onChange={(e) => setPerformanceTo(e.target.value)} sx={{ width: 155 }} slotProps={{ inputLabel: { shrink: true } }} />
						</TabActions>
						<MyPerformancePanel from={performanceFrom} to={performanceTo} />
					</>
				)}
			</TabActionsSlot.Provider>
		</Stack>
	);
}
