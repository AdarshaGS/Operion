import type { SkippedStaff } from "../../api/payroll";

export function skipReasonText(reason: SkippedStaff["reason"]): string {
	return reason === "NO_SALARY_STRUCTURE" ? "no salary structure" : "left without a leaving date";
}

export function SkippedStaffList({ staff }: { staff: SkippedStaff[] }) {
	return (
		<ul style={{ margin: "4px 0", paddingLeft: 20 }}>
			{staff.map((s) => (
				<li key={s.staffProfileId}>
					{s.name} ({s.employeeCode}): {skipReasonText(s.reason)}
				</li>
			))}
		</ul>
	);
}
