import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { listAcademicYears } from "../../api/academicYears";
import { ApiError } from "../../api/client";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { ClassSubjectsPanel } from "./ClassSubjectsPanel";
import { useClassLabel } from "./classLabel";
import { SectionScopedPicker } from "./SectionScopedPicker";
import { SectionsPanel } from "./SectionsPanel";
import { TeacherAssignmentsPanel } from "./TeacherAssignmentsPanel";
import { useClassSummaries } from "./useClassSummaries";

const SUB_TABS = ["overview", "sections", "subjects"] as const;
type SubTab = (typeof SUB_TABS)[number];
const SUB_TAB_LABELS: Record<SubTab, string> = { overview: "Overview", sections: "Sections", subjects: "Subjects & Teachers" };

function OverviewPanel({ schoolClass, classId }: { schoolClass: SchoolClassResponse | null; classId: number }) {
	const summary = useClassSummaries([classId]).get(classId);
	const [yearName, setYearName] = useState<string | null>(null);
	const yearId = schoolClass?.academicYearId;
	useEffect(() => {
		if (yearId === undefined) return;
		listAcademicYears()
			.then((years) => setYearName(years.find((y) => y.id === yearId)?.name ?? null))
			.catch(() => {});
	}, [yearId]);
	const rows: [string, string][] = [
		["Campus", schoolClass?.campusName || "—"],
		["Academic year", yearName ?? "—"],
		["Sections", summary && summary.sections.length > 0 ? summary.sections.map((s) => s.name).join(", ") : "—"],
		["Students", summary?.students != null ? String(summary.students) : "—"],
		["Class teachers", summary && summary.classTeachers.length > 0 ? summary.classTeachers.map((t) => `${t.section}: ${t.name}`).join(", ") : "—"],
	];
	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={1}>
				{rows.map(([label, value]) => (
					<Typography key={label}>
						<strong>{label}:</strong> {value}
					</Typography>
				))}
			</Stack>
		</Paper>
	);
}

/** No GET-by-id endpoint exists on SchoolClassController - at the scale of "classes in
 * one school" (tens, not thousands), resolving the current class from the already-cheap
 * list call is simpler than adding a single-purpose endpoint for it. Thin composition of
 * ClassSubjectsPanel/SectionsPanel (#246) - the same two panels also appear inline in
 * AcademicsPage's tabbed configuration area; this route stays for direct/bookmarked links
 * (e.g. the Academic Setup wizard's "add sections to this class" flow). */
export function SchoolClassSectionsPage() {
	const { classId } = useParams<{ classId: string }>();
	const navigate = useNavigate();
	const [schoolClass, setSchoolClass] = useState<SchoolClassResponse | null>(null);
	const classLabel = useClassLabel();
	const [error, setError] = useState<string | null>(null);
	const [searchParams, setSearchParams] = useSearchParams();
	const requested = searchParams.get("tab");
	const tab: SubTab = SUB_TABS.find((t) => t === requested) ?? "overview";

	useEffect(() => {
		if (!classId) return;
		const id = Number(classId);
		listSchoolClasses()
			.then((classes) => setSchoolClass(classes.find((c) => c.id === id) ?? null))
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load class"));
	}, [classId]);

	if (!classId) return null;
	const id = Number(classId);

	return (
		<Stack spacing={2}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
				<Tooltip title="Back to academics">
					<IconButton onClick={() => navigate("/academics")} aria-label="Back to academics" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h4" component="h1">
					{schoolClass ? classLabel(schoolClass) : `Class #${classId}`}
				</Typography>
			</Stack>

			{error && <Alert severity="error">{error}</Alert>}

			<Tabs value={tab} onChange={(_, value: SubTab) => setSearchParams({ tab: value })}>
				{SUB_TABS.map((t) => (
					<Tab key={t} label={SUB_TAB_LABELS[t]} value={t} />
				))}
			</Tabs>

			{tab === "overview" && <OverviewPanel schoolClass={schoolClass} classId={id} />}
			{tab === "sections" && (
				<SectionsPanel classId={id} onSectionClick={(section) => navigate(`/academics/classes/${classId}/sections/${section.id}`)} />
			)}
			{tab === "subjects" && (
				<Stack spacing={2}>
					<ClassSubjectsPanel classId={id} />
					<SectionScopedPicker classId={id} noun="teacher assignments" render={(sectionId) => <TeacherAssignmentsPanel sectionId={sectionId} />} />
				</Stack>
			)}
		</Stack>
	);
}
