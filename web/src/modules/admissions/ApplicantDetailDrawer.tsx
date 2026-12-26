import { useCallback, useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import {
	admissionApplicantName,
	getApplicantHistory,
	listApplicantFollowUps,
	logApplicantFollowUp,
	recordApplicantAdmissionFee,
	updateApplicantGuardianContact,
	type AdmissionApplicantResponse,
	type FollowUpChannel,
	type FollowUpResponse,
	type StageHistoryEntry,
} from "../../api/admissions";
import { ApiError } from "../../api/client";
import { todayIso } from "../../layout/selectedDate";
import { useCan } from "../../auth/useCan";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { ApplicantAssessmentTab } from "./ApplicantAssessmentTab";
import { ApplicantDocumentsTab } from "./ApplicantDocumentsTab";
import { ApplicantVerifyTab } from "./ApplicantVerifyTab";
import { FEE_MODES, feeModeLabel } from "./feeModes";
import { FOLLOW_UP_CHANNELS, allowedNextStages, channelLabel, statusColor, statusLabel } from "./admissionStatus";

const TABS = ["Overview", "History", "Follow-ups", "Documents", "Assessment", "Admission fee", "Verify"] as const;

function errMsg(err: unknown, fallback: string) {
	return err instanceof ApiError ? err.message : fallback;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="body2">{value || "—"}</Typography>
		</Box>
	);
}

/** Side drawer with everything about one applicant: details, stage history, follow-ups, documents, assessment, fee and verification. */
export function ApplicantDetailDrawer({
	applicant,
	onClose,
	onChanged,
}: {
	applicant: AdmissionApplicantResponse | null;
	onClose: () => void;
	/** Called after any change so the queue behind the drawer refreshes. */
	onChanged: () => void;
}) {
	const [tab, setTab] = useState(0);
	const [current, setCurrent] = useState<AdmissionApplicantResponse | null>(applicant);

	// The page re-passes the refreshed applicant after every change, so Overview stays current; the tab only resets
	// when a different applicant is opened.
	useEffect(() => {
		setCurrent(applicant);
	}, [applicant]);
	const applicantId = applicant?.id;
	useEffect(() => {
		setTab(0);
	}, [applicantId]);

	return (
		<Drawer anchor="right" open={applicant !== null} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 560 } } } }}>
			{current && (
				<Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
					<Stack direction="row" sx={{ p: 2, alignItems: "center", justifyContent: "space-between" }}>
						<Box>
							<Typography variant="h6">{admissionApplicantName(current)}</Typography>
							<Chip label={statusLabel(current.status)} color={statusColor(current.status)} size="small" />
						</Box>
						<IconButton aria-label="Close" onClick={onClose}>
							<CloseIcon />
						</IconButton>
					</Stack>
					<Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto">
						{TABS.map((t) => (
							<Tab key={t} label={t} />
						))}
					</Tabs>
					<Divider />
					<Box sx={{ p: 2, overflowY: "auto", flex: 1 }}>
						{tab === 0 && (
							<OverviewTab
								key={current.id}
								applicant={current}
								onSaved={(updated) => {
									setCurrent((prev) => (prev ? { ...prev, ...updated } : prev));
									onChanged();
								}}
							/>
						)}
						{tab === 1 && <HistoryTab applicantId={current.id} status={current.status} />}
						{tab === 2 && <FollowUpsTab applicantId={current.id} onChanged={onChanged} />}
						{tab === 3 && <ApplicantDocumentsTab applicantId={current.id} onChanged={onChanged} />}
						{tab === 4 && <ApplicantAssessmentTab applicantId={current.id} onChanged={onChanged} />}
						{tab === 5 && (
							<FeeTab
								applicant={current}
								onSaved={(updated) => {
									setCurrent((prev) => (prev ? { ...prev, ...updated } : prev));
									onChanged();
								}}
							/>
						)}
						{tab === 6 && <ApplicantVerifyTab applicantId={current.id} onChanged={onChanged} />}
					</Box>
				</Box>
			)}
		</Drawer>
	);
}

function OverviewTab({ applicant: a, onSaved }: { applicant: AdmissionApplicantResponse; onSaved: (updated: AdmissionApplicantResponse) => void }) {
	const canManage = useCan("STUDENT_MANAGE");
	const [editingGuardian, setEditingGuardian] = useState(false);
	// A closed application (approved, rejected, withdrawn) has no next stage and its details are fixed.
	const open = allowedNextStages(a.status).length > 0;
	return (
		<Stack spacing={2}>
			<Field label="Stage" value={statusLabel(a.status)} />
			{a.status === "REJECTED" && <Field label="Rejection reason" value={a.rejectionReason} />}
			{a.status === "WAITLISTED" && <Field label="Waitlist position" value={a.waitlistPosition?.toString()} />}
			<Field label="Date of birth" value={a.dateOfBirth} />
			<Field label="Class applied for" value={a.desiredGrade?.name} />
			{editingGuardian ? (
				<GuardianContactForm
					applicant={a}
					onCancel={() => setEditingGuardian(false)}
					onSaved={(updated) => {
						setEditingGuardian(false);
						onSaved(updated);
					}}
				/>
			) : (
				<>
					<Field label="Guardian" value={a.guardianName} />
					<Field label="Guardian phone" value={a.guardianPhone} />
					<Field label="Guardian email" value={a.guardianEmail} />
					{canManage && open && (
						<Button size="small" variant="outlined" onClick={() => setEditingGuardian(true)} sx={{ alignSelf: "flex-start" }}>
							{a.guardianName || a.guardianPhone ? "Edit guardian contact" : "Add guardian contact"}
						</Button>
					)}
				</>
			)}
			<Field label="Enquiry date" value={a.inquiryDate} />
			<Field label="Source" value={a.source} />
			<Field label="Next follow-up" value={a.nextFollowUpDate} />
			<Field label="Notes" value={a.notes} />
			<Field label="Record verified" value={a.verifiedAt ? "Yes" : "No"} />
		</Stack>
	);
}

function GuardianContactForm({
	applicant,
	onCancel,
	onSaved,
}: {
	applicant: AdmissionApplicantResponse;
	onCancel: () => void;
	onSaved: (updated: AdmissionApplicantResponse) => void;
}) {
	const stamp = useSuccessStamp();
	const [name, setName] = useState(applicant.guardianName ?? "");
	const [phone, setPhone] = useState(applicant.guardianPhone ?? "");
	const [email, setEmail] = useState(applicant.guardianEmail ?? "");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		setError(null);
		try {
			const updated = await updateApplicantGuardianContact(applicant.id, {
				guardianName: name.trim(),
				guardianPhone: phone.trim(),
				guardianEmail: email.trim() || null,
			});
			stamp.show("Guardian contact saved");
			onSaved(updated);
		} catch (err) {
			setError(errMsg(err, "Failed to save the guardian contact"));
			setSaving(false);
		}
	}

	return (
		<Stack component="form" spacing={2} onSubmit={handleSave}>
			{applicant.verifiedAt && <Alert severity="warning">Saving a change means this record has to be verified again.</Alert>}
			{error && <Alert severity="error">{error}</Alert>}
			<TextField label="Guardian name" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} required autoFocus fullWidth />
			<TextField label="Guardian phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} slotProps={{ htmlInput: { maxLength: 30 } }} required fullWidth />
			<TextField label="Guardian email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} fullWidth />
			<Stack direction="row" spacing={1}>
				<Button type="submit" variant="contained" disabled={saving || !name.trim() || !phone.trim()}>
					Save
				</Button>
				<Button onClick={onCancel} disabled={saving}>
					Cancel
				</Button>
			</Stack>
		</Stack>
	);
}

function HistoryTab({ applicantId, status }: { applicantId: number; status: string }) {
	const [entries, setEntries] = useState<StageHistoryEntry[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		getApplicantHistory(applicantId)
			.then(setEntries)
			.catch((err) => setError(errMsg(err, "Failed to load history")));
	}, [applicantId, status]);
	if (error) return <Alert severity="error">{error}</Alert>;
	if (entries && entries.length === 0) return <Alert severity="info">No stage changes recorded yet.</Alert>;
	return (
		<List dense disablePadding>
			{entries?.map((h) => (
				<ListItem key={h.id} disableGutters divider>
					<ListItemText
						primary={`${h.fromStatus ? statusLabel(h.fromStatus) : "New"} → ${statusLabel(h.toStatus)}`}
						secondary={[new Date(h.changedAt).toLocaleString(), h.reason, h.notes].filter(Boolean).join(" · ")}
					/>
				</ListItem>
			))}
		</List>
	);
}

function FollowUpsTab({ applicantId, onChanged }: { applicantId: number; onChanged: () => void }) {
	const canManage = useCan("STUDENT_MANAGE");
	const stamp = useSuccessStamp();
	const [items, setItems] = useState<FollowUpResponse[] | null>(null);
	const [channel, setChannel] = useState<FollowUpChannel>("CALL");
	const [notes, setNotes] = useState("");
	const [next, setNext] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const load = useCallback(() => {
		listApplicantFollowUps(applicantId)
			.then(setItems)
			.catch((err) => setError(errMsg(err, "Failed to load follow-ups")));
	}, [applicantId]);
	useEffect(load, [load]);

	async function handleAdd(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		setError(null);
		try {
			await logApplicantFollowUp(applicantId, { followUpDate: todayIso(), channel, notes: notes || null, nextFollowUpDate: next || null });
			setNotes("");
			setNext("");
			stamp.show("Follow-up added");
			load();
			onChanged();
		} catch (err) {
			setError(errMsg(err, "Failed to add the follow-up"));
		} finally {
			setSaving(false);
		}
	}

	return (
		<Stack spacing={2}>
			{error && <Alert severity="error">{error}</Alert>}
			{canManage && (
				<Stack component="form" spacing={2} onSubmit={handleAdd}>
					<Stack direction="row" spacing={2}>
						<TextField select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as FollowUpChannel)} fullWidth>
							{FOLLOW_UP_CHANNELS.map((c) => (
								<MenuItem key={c} value={c}>
									{channelLabel(c)}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Next follow-up" type="date" value={next} onChange={(e) => setNext(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
					</Stack>
					<TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} multiline minRows={2} fullWidth />
					<Button type="submit" variant="contained" disabled={saving} sx={{ alignSelf: "flex-start" }}>
						Add follow-up
					</Button>
				</Stack>
			)}
			{items && items.length === 0 && <Alert severity="info">No follow-ups logged yet.</Alert>}
			<List dense disablePadding>
				{items?.map((f) => (
					<ListItem key={f.id} disableGutters divider>
						<ListItemText
							primary={`${f.followUpDate} · ${channelLabel(f.channel)}`}
							secondary={[f.notes, f.outcome, f.nextFollowUpDate ? `Next: ${f.nextFollowUpDate}` : null].filter(Boolean).join(" · ")}
						/>
					</ListItem>
				))}
			</List>
		</Stack>
	);
}

function FeeTab({ applicant, onSaved }: { applicant: AdmissionApplicantResponse; onSaved: (updated: AdmissionApplicantResponse) => void }) {
	const canManage = useCan("STUDENT_MANAGE");
	const stamp = useSuccessStamp();
	const [amount, setAmount] = useState(applicant.admissionFeeAmount?.toString() ?? "");
	const [mode, setMode] = useState(applicant.admissionFeeMode ?? "CASH");
	const [reference, setReference] = useState(applicant.admissionFeeReference ?? "");
	const [paidOn, setPaidOn] = useState(applicant.admissionFeePaidOn ?? todayIso());
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		setSaving(true);
		setError(null);
		try {
			const updated = await recordApplicantAdmissionFee(applicant.id, { amount: Number(amount), mode, reference: reference || null, paidOn });
			stamp.show("Admission fee recorded");
			onSaved(updated);
		} catch (err) {
			setError(errMsg(err, "Failed to record the admission fee"));
		} finally {
			setSaving(false);
		}
	}

	const modeOptions = FEE_MODES[mode] ? FEE_MODES : { ...FEE_MODES, [mode]: feeModeLabel(mode) };
	return (
		<Stack component="form" spacing={2} onSubmit={handleSave}>
			<Alert severity="info">For records only — does not block admission.</Alert>
			{error && <Alert severity="error">{error}</Alert>}
			<Stack direction="row" spacing={2}>
				<TextField label="Amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!canManage} required fullWidth />
				<TextField select label="Mode" value={mode} onChange={(e) => setMode(e.target.value)} disabled={!canManage} fullWidth>
					{Object.entries(modeOptions).map(([code, label]) => (
						<MenuItem key={code} value={code}>
							{label}
						</MenuItem>
					))}
				</TextField>
			</Stack>
			<Stack direction="row" spacing={2}>
				<TextField label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} disabled={!canManage} fullWidth />
				<TextField label="Paid on" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} disabled={!canManage} required slotProps={{ inputLabel: { shrink: true } }} fullWidth />
			</Stack>
			{canManage && (
				<Button type="submit" variant="contained" disabled={saving || amount === "" || !paidOn} sx={{ alignSelf: "flex-start" }}>
					Save admission fee
				</Button>
			)}
		</Stack>
	);
}
