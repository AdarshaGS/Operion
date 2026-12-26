import { useEffect, useState } from "react";
import { getFeeOverview } from "../../api/feeOverview";
import type { FeeTarget } from "./collectFeeLink";

/** "Name · Class" for a fee page's heading. The opener normally passes it; opened from a pasted link there is none, so
 * look it up - money must never be taken against an unnamed student. Null while unknown. */
export function useFeeStudentLabel(target: FeeTarget | null, knownLabel: string | undefined): string | null {
	const enrollmentId = target?.studentEnrollmentId;
	const yearId = target?.academicYearId;
	const [loadedLabel, setLoadedLabel] = useState<string | null>(null);

	useEffect(() => {
		setLoadedLabel(null);
		if (enrollmentId === undefined || knownLabel) return;
		let cancelled = false;
		getFeeOverview(yearId)
			.then((overview) => {
				const row = overview.ledger.find((r) => r.studentEnrollmentId === enrollmentId);
				if (!cancelled && row) setLoadedLabel(`${row.studentName} · ${row.classLabel}`);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [enrollmentId, yearId, knownLabel]);

	return knownLabel ?? loadedLabel;
}
