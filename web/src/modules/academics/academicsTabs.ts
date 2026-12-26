/** Routing for /academics: three top-level groups (Classes / Timetable / More) addressed by ?tab=. The ten
 * tab keys the page used to have are mapped onto the new ones so deep links (e.g. a leave's "Assign cover") keep working. */
export type AcademicsGroup = "classes" | "timetable" | "more";

const TAB_GROUPS: Record<string, AcademicsGroup> = {
	classes: "classes",
	timetable: "timetable",
	cover: "timetable",
	conflicts: "timetable",
	gradeLevels: "more",
	subjects: "more",
	periods: "more",
	rooms: "more",
};

export function resolveTab(
	params: URLSearchParams,
	canViewTimetable: boolean,
): { tab: string; group: AcademicsGroup; redirect?: URLSearchParams } {
	const requested = params.get("tab");

	if (requested === "sections" || requested === "classOfferings" || requested === "teacherAssignments") {
		return { tab: "classes", group: "classes", redirect: new URLSearchParams({ tab: "classes" }) };
	}
	if (requested === "substitutions" || requested === "uncovered") {
		const cover = requested === "uncovered" && canViewTimetable ? "uncovered" : "substitutions";
		const redirect = new URLSearchParams({ tab: "cover", cover });
		if (requested === "substitutions") {
			for (const key of ["teacher", "from", "to"]) {
				const value = params.get(key);
				if (value !== null) redirect.set(key, value);
			}
		}
		return { tab: "cover", group: "timetable", redirect };
	}

	const tab = requested !== null && Object.prototype.hasOwnProperty.call(TAB_GROUPS, requested) ? requested : "classes";
	return { tab, group: TAB_GROUPS[tab] };
}
