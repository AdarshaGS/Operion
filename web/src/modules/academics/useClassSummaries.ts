import { useEffect, useMemo, useState } from "react";
import { listSectionEnrollments } from "../../api/enrollments";
import { listPersons } from "../../api/persons";
import { listSections, type SectionResponse } from "../../api/sections";
import { listTeacherAssignmentsForSection } from "../../api/teacherAssignments";

export interface ClassSummary {
	sections: SectionResponse[];
	/** Current students across the class's sections; null when no enrolment lookup was permitted/succeeded. */
	students: number | null;
	/** Active HOMEROOM teachers, one per section that has one. */
	classTeachers: { section: string; name: string }[];
}

/** Sections, current student count and class teachers (active HOMEROOM assignments) for each class. A lookup the
 * caller isn't permitted to make just leaves that part empty / null. */
export function useClassSummaries(classIds: number[]): Map<number, ClassSummary> {
	// Stable primitive key so a new array with the same ids doesn't refetch.
	const key = useMemo(() => [...new Set(classIds)].sort((a, b) => a - b).join(","), [classIds]);
	const [summaries, setSummaries] = useState<Map<number, ClassSummary>>(new Map());

	useEffect(() => {
		const ids = key === "" ? [] : key.split(",").map(Number);
		if (ids.length === 0) {
			setSummaries(new Map());
			return;
		}
		let cancelled = false;
		(async () => {
			const personNames = new Map<number, string>();
			await listPersons()
				.then((persons) => persons.forEach((p) => personNames.set(p.id, `${p.firstName} ${p.lastName}`)))
				.catch(() => {});
			const entries = await Promise.all(
				ids.map(async (classId): Promise<[number, ClassSummary]> => {
					const sections = await listSections(classId).catch(() => [] as SectionResponse[]);
					const perSection = await Promise.all(
						sections.map(async (section) => {
							const [enrollments, assignments] = await Promise.all([
								listSectionEnrollments(section.id).catch(() => null),
								listTeacherAssignmentsForSection(section.id).catch(() => null),
							]);
							const homeroom = assignments?.find((a) => a.assignmentType === "HOMEROOM" && a.status === "ACTIVE" && !a.endDate);
							return {
								students: enrollments ? enrollments.filter((e) => e.current).length : null,
								teacher: homeroom
									? { section: section.name, name: personNames.get(homeroom.teacherPersonId) ?? `Person #${homeroom.teacherPersonId}` }
									: null,
							};
						}),
					);
					const counts = perSection.map((s) => s.students).filter((n): n is number => n !== null);
					return [
						classId,
						{
							sections,
							students: counts.length > 0 ? counts.reduce((a, b) => a + b, 0) : null,
							classTeachers: perSection.flatMap((s) => (s.teacher ? [s.teacher] : [])),
						},
					];
				}),
			);
			if (!cancelled) setSummaries(new Map(entries));
		})();
		return () => {
			cancelled = true;
		};
	}, [key]);

	return summaries;
}
