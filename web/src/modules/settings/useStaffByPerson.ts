import { useCallback, useEffect, useMemo, useState } from "react";
import { useCan } from "../../auth/useCan";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";

/** The HR staff roster (one request, no per-row lookups), indexed by person. Staff ID and joining date live on the staff
 * profile, so the Users list and member page read them from here rather than from the membership copies. Needs HR_VIEW
 * (GET /hr/staff); without it `canViewStaff` is false and the roster stays empty. */
export function useStaffByPerson() {
	const canViewStaff = useCan("HR_VIEW");
	const [staff, setStaff] = useState<StaffProfileResponse[]>([]);

	const reload = useCallback(() => {
		if (!canViewStaff) return;
		listStaffProfiles()
			.then(setStaff)
			.catch(() => undefined);
	}, [canViewStaff]);

	useEffect(() => {
		reload();
	}, [reload]);

	const byPersonId = useMemo(() => new Map(staff.map((profile) => [profile.personId, profile])), [staff]);
	return { canViewStaff, staff, byPersonId, reload };
}
