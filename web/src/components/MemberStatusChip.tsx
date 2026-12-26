import Typography from "@mui/material/Typography";

/** Member/login status as plain text - no coloured chip for any status. The only colour is the
 * green tick beside a name on detail-page headers. Shared across Settings > Users, User detail
 * and HR > Staff detail so every screen shows status the same way. */
const MEMBER_STATUS_LABEL: Record<string, string> = {
	INVITED: "Invited",
	ACTIVE: "Active",
	INACTIVE: "Inactive",
};

export function MemberStatusChip({ status }: { status: string }) {
	return (
		<Typography variant="body2" component="span">
			{MEMBER_STATUS_LABEL[status] ?? status}
		</Typography>
	);
}
