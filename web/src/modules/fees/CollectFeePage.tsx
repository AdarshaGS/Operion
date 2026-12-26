import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useBackTarget } from "../../utils/useBackTarget";
import { recordPaymentLink, targetFromParams, type CollectFeeState } from "./collectFeeLink";
import { StudentFeesPanel } from "./StudentFeesPanel";
import { useFeeStudentLabel } from "./useFeeStudentLabel";

/** Fee collection for one student. The student comes from the URL (a ledger row, or the student's own page), so a
 * reload stays on them; a link that names no student goes to the fee ledger. */
export function CollectFeePage() {
	const navigate = useNavigate();
	const back = useBackTarget("/fees");
	const state = useLocation().state as CollectFeeState | null;
	const [params] = useSearchParams();
	const target = targetFromParams(params);
	const studentLabel = useFeeStudentLabel(target, state?.studentLabel);

	if (!target) return <Navigate to="/fees" replace />;

	return (
		<Stack spacing={3}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
				<Tooltip title="Back">
					<IconButton onClick={() => navigate(back.path)} aria-label="Back" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0 }}>
					{studentLabel ?? "Student fees"}
				</Typography>
			</Box>

			<StudentFeesPanel
				key={target.studentEnrollmentId}
				{...target}
				openAssignOnLoad={params.get("assign") === "1"}
				onRecordPayment={() => navigate(...recordPaymentLink(target, state))}
			/>
		</Stack>
	);
}
