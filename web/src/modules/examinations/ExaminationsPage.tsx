import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import AssignmentIcon from "@mui/icons-material/Assignment";
import BarChartIcon from "@mui/icons-material/BarChart";
import EditNoteIcon from "@mui/icons-material/EditNote";
import EventIcon from "@mui/icons-material/Event";
import GradeIcon from "@mui/icons-material/Grade";
import GradingIcon from "@mui/icons-material/Grading";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import SettingsIcon from "@mui/icons-material/Settings";
import { ApiError } from "../../api/client";
import { getExamOverview, type ExamOverviewResponse } from "../../api/examOverview";
import { useCan } from "../../auth/useCan";
import { KpiTile } from "../../components/DashboardKit";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { CreateExamDialog } from "./CreateExamDialog";
import { ExaminationSettingsPanel } from "./ExaminationSettingsPanel";
import { ExamsOverviewPanel } from "./ExamsOverviewPanel";
import { GradingScalesPanel } from "./GradingScalesPanel";

function formatDate(iso: string | null | undefined): string {
	return iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
}


/** Examinations landing page - headline counts for the top-bar academic year over the exam list; Grading scales
 * and Settings open from its actions menu (?view=). Per-exam work (schedules, marks entry, report cards) stays on the exam detail page the overview rows open. */
export function ExaminationsPage() {
	const navigate = useNavigate();
	// In the URL so the browser's Back button returns from Grading scales / Settings to the overview.
	const [searchParams, setSearchParams] = useSearchParams();
	const requestedView = searchParams.get("view");
	const view = requestedView === "grading" || requestedView === "settings" ? requestedView : "overview";
	const academicYearId = useSelectedAcademicYearId(); // the top-bar year
	const [reload, setReload] = useState(0);
	const [overview, setOverview] = useState<ExamOverviewResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const canCreate = useCan("EXAM_MANAGE");
	const canSeeYearResults = useCan("REPORT_CARD_PUBLISH");

	useEffect(() => {
		setOverview(null);
		if (!academicYearId) return;
		let stale = false; // a slow answer for the previous year must not replace the new year's
		getExamOverview(academicYearId)
			.then((result) => {
				if (stale) return;
				setOverview(result);
				setError(null);
			})
			.catch((err) => {
				if (!stale) setError(err instanceof ApiError ? err.message : "Failed to load examinations");
			});
		return () => {
			stale = true;
		};
	}, [academicYearId, reload]);

	function openView(next: "grading" | "settings") {
		setMenuAnchor(null);
		setSearchParams({ view: next });
	}

	const openFirst = (examId: number | undefined) => (examId ? () => navigate(`/examinations/exams/${examId}`) : undefined);

	return (
		<Stack spacing={3}>
			{error && <Alert severity="error">{error}</Alert>}

			{view === "overview" ? (
				<>
					<Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" } }}>
						<KpiTile icon={<AssignmentIcon />} tint="violet" label="Total examinations" value={overview?.totalExams ?? "—"} detail={overview ? "this academic year" : undefined} />
						<KpiTile
							icon={<EventIcon />}
							tint="blue"
							label="Upcoming examinations"
							value={overview?.upcomingExams ?? "—"}
							detail={overview?.nextExam ? `Next: ${overview.nextExam.name} · ${formatDate(overview.nextExam.startDate)}` : overview ? "None scheduled" : undefined}
							onClick={openFirst(overview?.nextExam?.examId)}
						/>
						<KpiTile
							icon={<EditNoteIcon />}
							tint="orange"
							label="Marks pending"
							value={overview?.marksPendingSubjects ?? "—"}
							detail={overview ? `Subject${overview.marksPendingSubjects === 1 ? "" : "s"} across ${overview.marksPendingClasses} class${overview.marksPendingClasses === 1 ? "" : "es"}` : undefined}
						/>
						<KpiTile
							icon={<BarChartIcon />}
							tint="green"
							label="Results published"
							value={overview?.resultsPublishedExams ?? "—"}
							detail={overview ? (overview.lastPublished ? `Last: ${overview.lastPublished.name}${overview.lastPublished.endDate ? ` · ${formatDate(overview.lastPublished.endDate)}` : ""}` : "None yet") : undefined}
							onClick={openFirst(overview?.lastPublished?.examId)}
						/>
					</Box>

					<ExamsOverviewPanel
						overview={overview}
						actions={
							<IconButton aria-label="Examination actions" aria-haspopup="menu" aria-expanded={Boolean(menuAnchor)} onClick={(event) => setMenuAnchor(event.currentTarget)}>
								<MoreVertIcon fontSize="small" />
							</IconButton>
						}
					/>
				</>
			) : (
				<>
					<Button startIcon={<ArrowBackIcon />} onClick={() => setSearchParams({})} sx={{ alignSelf: "flex-start" }}>
						Back to examinations
					</Button>
					{view === "grading" ? <GradingScalesPanel /> : <ExaminationSettingsPanel />}
				</>
			)}

			<Menu
				anchorEl={menuAnchor}
				open={Boolean(menuAnchor)}
				onClose={() => setMenuAnchor(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				{canCreate && (
					<MenuItem
						disabled={!academicYearId}
						onClick={() => {
							setMenuAnchor(null);
							setCreateOpen(true);
						}}
					>
						<ListItemIcon>
							<AddIcon fontSize="small" />
						</ListItemIcon>
						Create examination
					</MenuItem>
				)}
				{canSeeYearResults && (
					<MenuItem onClick={() => navigate("/examinations/year-results")}>
						<ListItemIcon>
							<GradingIcon fontSize="small" />
						</ListItemIcon>
						Year results
					</MenuItem>
				)}
				<MenuItem onClick={() => openView("grading")}>
					<ListItemIcon>
						<GradeIcon fontSize="small" />
					</ListItemIcon>
					Grading scales
				</MenuItem>
				<MenuItem onClick={() => openView("settings")}>
					<ListItemIcon>
						<SettingsIcon fontSize="small" />
					</ListItemIcon>
					Settings
				</MenuItem>
			</Menu>

			<CreateExamDialog
				open={createOpen}
				academicYearId={academicYearId}
				onClose={() => setCreateOpen(false)}
				onCreated={() => {
					setCreateOpen(false);
					setReload((n) => n + 1);
				}}
			/>
		</Stack>
	);
}
