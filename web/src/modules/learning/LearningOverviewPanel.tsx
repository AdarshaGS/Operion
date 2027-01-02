import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { getLearningOverview, type LearningOverview, type LearningScope } from "../../api/learning";
import { formatDiaryDate } from "./diaryMessage";

/** The principal's view: lesson plans waiting, syllabus running behind and teachers not setting homework. */
export function LearningOverviewPanel({
	scope,
	campusId = null,
	academicYearId = null,
	onOpenLessonPlans,
	onOpenSyllabus,
}: {
	scope: LearningScope;
	campusId?: number | null;
	academicYearId?: number | null;
	onOpenLessonPlans: () => void;
	onOpenSyllabus: (selection: { classId: number; subjectId: number }) => void;
}) {
	const [overview, setOverview] = useState<LearningOverview | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let current = true;
		setOverview(null);
		setError(null);
		getLearningOverview(campusId, academicYearId)
			.then((result) => {
				if (current) setOverview(result);
			})
			.catch((err) => {
				if (current) setError(err instanceof ApiError ? err.message : "Failed to load the overview");
			});
		return () => {
			current = false;
		};
	}, [campusId, academicYearId]);

	if (error) return <Alert severity="error">{error}</Alert>;
	if (!overview) return <CircularProgress />;

	return (
		<Stack spacing={3}>
			<Paper variant="outlined" sx={{ p: 2 }}>
				<Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}>
					<div>
						<Typography variant="h6">Lesson plans awaiting review</Typography>
						<Typography color="text.secondary">{overview.plansAwaitingReview === 0 ? "All good. No plans are waiting." : `${overview.plansAwaitingReview} waiting for review`}</Typography>
					</div>
					{scope.reviewer && overview.plansAwaitingReview > 0 && <Button onClick={onOpenLessonPlans}>Open lesson plans</Button>}
				</Stack>
			</Paper>

			<Paper variant="outlined" sx={{ p: 2 }}>
				<Typography variant="h6" sx={{ mb: 1 }}>Syllabus running behind</Typography>
				{overview.syllabusBehind.length === 0 ? (
					<Typography color="text.secondary">All good. Every class is on track.</Typography>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Class</TableCell>
								<TableCell>Subject</TableCell>
								<TableCell align="right">Done</TableCell>
								<TableCell align="right">Behind</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{overview.syllabusBehind.map((row) => (
								<TableRow key={`${row.sectionId}:${row.subjectId}`} hover>
									<TableCell>{row.className}-{row.sectionName}</TableCell>
									<TableCell>{row.subjectName}</TableCell>
									<TableCell align="right">{row.completed} of {row.total}</TableCell>
									<TableCell align="right">{row.behind} {row.behind === 1 ? "topic" : "topics"}</TableCell>
									<TableCell align="right"><Button size="small" onClick={() => onOpenSyllabus({ classId: row.classId, subjectId: row.subjectId })}>Open</Button></TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Paper>

			<Paper variant="outlined" sx={{ p: 2 }}>
				<Typography variant="h6" sx={{ mb: 1 }}>Teachers with no homework in the last {overview.homeworkDays} days</Typography>
				{overview.teachersWithoutHomework.length === 0 ? (
					<Typography color="text.secondary">All good. Every teacher has set homework.</Typography>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Teacher</TableCell>
								<TableCell>Sections</TableCell>
								<TableCell>Last homework</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{overview.teachersWithoutHomework.map((t) => (
								<TableRow key={t.personId}>
									<TableCell>{t.name}</TableCell>
									<TableCell>{t.sections.join(", ")}</TableCell>
									<TableCell>{t.lastAssignedOn ? formatDiaryDate(t.lastAssignedOn) : "Never"}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Paper>
		</Stack>
	);
}
