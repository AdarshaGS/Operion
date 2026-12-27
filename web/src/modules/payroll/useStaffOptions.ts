import { useEffect, useMemo, useState } from "react";
import { ApiError } from "../../api/client";
import { listPersons, type PersonResponse } from "../../api/persons";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import { useSelectedCampusId } from "../../layout/selectedCampus";

/** Payroll rows of the campus picked in the top bar (null = all campuses). Staff with no campus are always kept: otherwise a
 * single-campus school, which has no "All campuses" choice, could never see them. */
export function inCampusOrNone<T extends { campusId: number | null }>(items: T[], campusId: number | null): T[] {
	return campusId === null ? items : items.filter((item) => item.campusId == null || item.campusId === campusId);
}

/** Current staff of the campus picked in the top bar (and staff with no campus), labelled "Name (code)", for a staff picker. */
export function useStaffOptions(enabled: boolean): { options: { id: number; label: string }[]; error: string | null } {
	const [staff, setStaff] = useState<StaffProfileResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!enabled) return;
		listStaffProfiles()
			.then(setStaff)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load staff"));
		// Names are a convenience: without them the picker falls back to the person number and staff code.
		listPersons().then(setPersons).catch(() => {});
	}, [enabled]);

	const campusId = useSelectedCampusId();
	const options = useMemo(() => {
		const names = new Map(persons.map((p) => [p.id, `${p.firstName} ${p.lastName}`]));
		return inCampusOrNone(staff, campusId)
			.filter((s) => s.status === "ACTIVE" || s.status === "ON_LEAVE")
			.map((s) => ({ id: s.id, label: `${names.get(s.personId) ?? `Person #${s.personId}`} (${s.employeeCode})` }));
	}, [staff, campusId, persons]);
	return { options, error };
}
