import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { getStaffStatutory, saveStaffStatutory } from "../../api/payrollStatutory";
import { PayrollPageHeader } from "./PayrollPageHeader";
import { useStaffOptions } from "./useStaffOptions";

const BACK = "/payroll/statutory";

/** Adds (/payroll/statutory/staff/new, with a staff picker) or edits one person's PAN, UAN, ESI number and tax regime. */
export function StaffStatutoryPage() {
	const { staffProfileId } = useParams();
	// Keyed, so moving to another person's address starts a fresh form instead of keeping the previous person's.
	return <StaffStatutoryForm key={staffProfileId ?? "new"} staffProfileId={staffProfileId} />;
}

function StaffStatutoryForm({ staffProfileId }: { staffProfileId: string | undefined }) {
	const navigate = useNavigate();
	const isNew = staffProfileId === undefined;
	const { hasAnyPermission } = useAuth();
	const canEdit = hasAnyPermission(["HR_PAYROLL_VIEW"]) && hasAnyPermission(["PAYROLL_MANAGE", "HR_STAFF_MANAGE"]);
	const { options, error: staffError } = useStaffOptions(isNew && canEdit);
	const [staffId, setStaffId] = useState(staffProfileId ?? "");
	const [pan, setPan] = useState("");
	const [uan, setUan] = useState("");
	const [esiNumber, setEsiNumber] = useState("");
	const [pfOptOut, setPfOptOut] = useState(false);
	const [regime, setRegime] = useState<"NEW" | "OLD">("NEW");
	const [declared, setDeclared] = useState("");
	const [staffName, setStaffName] = useState("");
	const [loaded, setLoaded] = useState(false);
	// What the server returned, to tell an untouched (or masked) identifier from an edited or cleared one.
	const [original, setOriginal] = useState({ pan: "", uan: "", esiNumber: "" });
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Load the full record (whole PAN) for the chosen staff member; blank when they have none yet.
	useEffect(() => {
		setLoaded(false);
		setError(null);
		if (!staffId || !canEdit) return;
		let cancelled = false;
		getStaffStatutory(Number(staffId))
			.then((detail) => {
				if (cancelled) return;
				setStaffName(detail?.staffName ?? "");
				setOriginal({ pan: detail?.pan ?? "", uan: detail?.uan ?? "", esiNumber: detail?.esiNumber ?? "" });
				setPan(detail?.pan ?? "");
				setUan(detail?.uan ?? "");
				setEsiNumber(detail?.esiNumber ?? "");
				setPfOptOut(detail?.pfOptOut ?? false);
				setRegime(detail?.taxRegime ?? "NEW");
				setDeclared(detail?.oldRegimeAnnualDeclared == null ? "" : String(detail.oldRegimeAnnualDeclared));
				setLoaded(true);
			})
			.catch((err) => {
				if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load the details");
			});
		return () => {
			cancelled = true;
		};
	}, [staffId, canEdit]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		setBusy(true);
		try {
			// null = unchanged (untouched field, or a masked PAN); a field the user emptied is cleared explicitly.
			const pending = (value: string, before: string) => (value.trim() === before.trim() ? null : value.trim() || null);
			const cleared = (value: string, before: string) => before.trim() !== "" && value.trim() === "";
			await saveStaffStatutory(Number(staffId), {
				pan: pending(pan, original.pan),
				clearPan: cleared(pan, original.pan),
				uan: pending(uan, original.uan),
				clearUan: cleared(uan, original.uan),
				esiNumber: pending(esiNumber, original.esiNumber),
				clearEsiNumber: cleared(esiNumber, original.esiNumber),
				pfOptOut,
				taxRegime: regime,
				oldRegimeAnnualDeclared: declared === "" ? null : Number(declared),
			});
			navigate(BACK);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the details");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PayrollPageHeader title={!isNew && staffName ? `Statutory details - ${staffName}` : "Statutory details"} backTo={BACK} backLabel="Back to statutory" />
				{!canEdit ? (
					<Alert severity="info">You don't have permission to edit staff statutory details.</Alert>
				) : (
					<Stack component="form" spacing={2} onSubmit={handleSubmit} sx={{ maxWidth: 640 }}>
						{(error ?? staffError) && <Alert severity="error">{error ?? staffError}</Alert>}
						{isNew && (
							<TextField select label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)} required fullWidth>
								{options.map((option) => (
									<MenuItem key={option.id} value={String(option.id)}>
										{option.label}
									</MenuItem>
								))}
							</TextField>
						)}
						<TextField label="PAN" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} slotProps={{ htmlInput: { maxLength: 10 } }} helperText="For example ABCDE1234F" disabled={!loaded} />
						<TextField label="UAN" value={uan} onChange={(e) => setUan(e.target.value)} slotProps={{ htmlInput: { maxLength: 12 } }} helperText="12 digits" disabled={!loaded} />
						<TextField label="ESI number" value={esiNumber} onChange={(e) => setEsiNumber(e.target.value)} slotProps={{ htmlInput: { maxLength: 17 } }} helperText="17 digits" disabled={!loaded} />
						<FormControlLabel control={<Switch checked={pfOptOut} onChange={(e) => setPfOptOut(e.target.checked)} disabled={!loaded} />} label="Opted out of PF" />
						<TextField select label="Tax regime" value={regime} onChange={(e) => setRegime(e.target.value as "NEW" | "OLD")} disabled={!loaded}>
							<MenuItem value="NEW">New regime</MenuItem>
							<MenuItem value="OLD">Old regime</MenuItem>
						</TextField>
						{regime === "OLD" && (
							<TextField label="Declared annual deductions (old regime)" type="number" value={declared} onChange={(e) => setDeclared(e.target.value)} disabled={!loaded} />
						)}
						<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
							<Button onClick={() => navigate(BACK)}>Cancel</Button>
							<Button type="submit" variant="contained" disabled={busy || !loaded || !staffId}>
								Save
							</Button>
						</Stack>
					</Stack>
				)}
			</Stack>
		</Paper>
	);
}
