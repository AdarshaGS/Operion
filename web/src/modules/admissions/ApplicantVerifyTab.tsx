import { useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import { getApplicantVerification, verifyApplicant, type VerificationResponse } from "../../api/admissions";
import { ApiError } from "../../api/client";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";

/** Pre-admission verification: every checklist item must pass before the record can be verified (and then admitted). */
export function ApplicantVerifyTab({ applicantId, onChanged }: { applicantId: number; onChanged: () => void }) {
	const canVerify = useCan("ADMISSION_VERIFY");
	const stamp = useSuccessStamp();
	const [data, setData] = useState<VerificationResponse | null>(null);
	const [notes, setNotes] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const load = useCallback(() => {
		getApplicantVerification(applicantId)
			.then(setData)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the verification checklist"));
	}, [applicantId]);

	useEffect(load, [load]);

	async function handleVerify() {
		setSaving(true);
		setError(null);
		try {
			setData(await verifyApplicant(applicantId, notes.trim() || null));
			stamp.show("Record verified");
			onChanged();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to verify the record");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Stack spacing={2}>
			{error && <Alert severity="error">{error}</Alert>}
			{data?.verified && (
				<Alert severity="success">
					Verified{data.verifiedByUserId ? ` by user #${data.verifiedByUserId}` : ""}
					{data.verifiedAt ? ` on ${new Date(data.verifiedAt).toLocaleString()}` : ""}.{data.notes ? ` Notes: ${data.notes}` : ""}
				</Alert>
			)}
			<Stack component="ul" spacing={1} sx={{ listStyle: "none", p: 0, m: 0 }}>
				{data?.items.map((item) => (
					<Stack key={item.code} component="li" direction="row" spacing={1} sx={{ alignItems: "center" }}>
						{item.passed ? <CheckCircleIcon color="success" fontSize="small" titleAccess="Passed" /> : <CancelIcon color="error" fontSize="small" titleAccess="Not passed" />}
						<div>
							<Typography variant="body2">{item.label}</Typography>
							{item.detail && (
								<Typography variant="caption" color="text.secondary">
									{item.detail}
								</Typography>
							)}
						</div>
					</Stack>
				))}
			</Stack>
			{data && !data.verified && (
				<>
					<TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canVerify} multiline minRows={2} fullWidth />
					<Button variant="contained" sx={{ alignSelf: "flex-start" }} disabled={!canVerify || !data.allPassed || saving} onClick={handleVerify}>
						Verify record
					</Button>
					{!data.allPassed && (
						<Typography variant="caption" color="text.secondary">
							Every item above must pass before the record can be verified.
						</Typography>
					)}
				</>
			)}
		</Stack>
	);
}
