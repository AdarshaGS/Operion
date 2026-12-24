import { useEffect, useMemo, useState, type ReactNode } from "react";
import Alert from "@mui/material/Alert";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import { filterByAcademicYear, useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useCampusFiltered } from "../../layout/selectedCampus";
import { useClassLabel } from "./classLabel";

/** Class-offering selector - limited to the campus (every campus under "All campuses") and academic year picked in the top bar. */
function useSchoolClassOptions() {
	const [allClasses, setAllClasses] = useState<SchoolClassResponse[]>([]);
	const classLabel = useClassLabel();
	const campusClasses = useCampusFiltered(allClasses);
	const academicYearId = useSelectedAcademicYearId();
	const schoolClasses = useMemo(() => filterByAcademicYear(campusClasses, academicYearId), [campusClasses, academicYearId]);

	useEffect(() => {
		listSchoolClasses().then(setAllClasses).catch(() => {});
	}, []);

	return { schoolClasses, classLabel };
}

/** The picked class offering as a select value: starts on the first class, and moves to the first one again
 * when the campus changes and the pick is no longer among the (campus-filtered) classes. */
function useSelectedClassId(schoolClasses: SchoolClassResponse[]) {
	const [schoolClassId, setSchoolClassId] = useState("");

	useEffect(() => {
		if (schoolClasses.some((c) => String(c.id) === schoolClassId)) return;
		setSchoolClassId(schoolClasses.length > 0 ? String(schoolClasses[0].id) : "");
	}, [schoolClasses, schoolClassId]);

	return [schoolClassId, setSchoolClassId] as const;
}

/** Class-offering + section picker around a per-section panel. When `classId` is given the class picker is hidden
 * and that class is used (e.g. on a class's own page). */
export function SectionScopedPicker({
	noun,
	render,
	classId,
}: {
	noun: string;
	render: (sectionId: number, classId: number) => ReactNode;
	classId?: number;
}) {
	const { schoolClasses, classLabel } = useSchoolClassOptions();
	// Start on the first class offering and its first section so records show without a picker round-trip.
	const [pickedClassId, setSchoolClassId] = useSelectedClassId(schoolClasses);
	const schoolClassId = classId !== undefined ? String(classId) : pickedClassId;
	const [sectionId, setSectionId] = useState("");
	const [sections, setSections] = useState<SectionResponse[]>([]);

	useEffect(() => {
		setSectionId("");
		setSections([]);
		if (!schoolClassId) return;
		// Ignore a response for a class that is no longer selected, so a slow reply can't show another class's sections.
		let cancelled = false;
		listSections(Number(schoolClassId))
			.then((list) => {
				if (cancelled) return;
				setSections(list);
				if (list.length > 0) setSectionId(String(list[0].id));
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [schoolClassId]);

	return (
		<Stack spacing={2}>
			<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap" }}>
				{classId === undefined && (
					<TextField select label="Class" value={schoolClassId} onChange={(e) => setSchoolClassId(e.target.value)} sx={{ minWidth: 220 }}>
						{schoolClasses.map((schoolClass) => (
							<MenuItem key={schoolClass.id} value={schoolClass.id}>
								{classLabel(schoolClass)}
							</MenuItem>
						))}
					</TextField>
				)}
				<TextField select label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!schoolClassId} sx={{ minWidth: 160 }}>
					{sections.map((section) => (
						<MenuItem key={section.id} value={section.id}>
							{section.name}
						</MenuItem>
					))}
				</TextField>
			</Stack>

			{!sectionId && (
				<Alert severity="info">
					{schoolClassId ? "This class has no sections yet - add one from the class's page" : "No classes yet - create one under the Classes tab"} to manage {noun}.
				</Alert>
			)}
			{sectionId && render(Number(sectionId), Number(schoolClassId))}
		</Stack>
	);
}
