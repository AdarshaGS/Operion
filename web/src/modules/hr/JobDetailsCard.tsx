import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Grid from "@mui/material/Grid";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import EditIcon from "@mui/icons-material/Edit";
import { ViewField } from "../settings/ViewField";
import { DialogErrorAlert } from "../../components/DialogErrorAlert";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";
import { ApiError } from "../../api/client";
import type { CampusResponse } from "../../api/campuses";
import type { DepartmentResponse } from "../../api/departments";
import type { DesignationResponse } from "../../api/designations";
import type { PersonResponse } from "../../api/persons";
import { getStaffProfile, updateStaffProfile, type StaffProfileResponse } from "../../api/staffProfiles";

const EMPLOYMENT_TYPES = ["PERMANENT", "CONTRACT", "PART_TIME"];

/** "FULL_TIME" -> "Full time"; never show a raw enum key. */
function enumLabel(value: string | null | undefined): string {
	if (!value) return "";
	const words = value.toLowerCase().replace(/_/g, " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

interface JobForm {
	employeeCode: string;
	employmentType: string;
	dateOfJoining: string;
	reportingManagerId: number | "";
	campusId: number | "";
	departmentId: number | "";
	designationId: number | "";
	effectiveDate: string;
}

function toForm(profile: StaffProfileResponse): JobForm {
	return {
		employeeCode: profile.employeeCode,
		employmentType: profile.employmentType,
		dateOfJoining: profile.dateOfJoining,
		reportingManagerId: profile.reportingManagerId ?? "",
		campusId: profile.campusId ?? "",
		departmentId: profile.departmentId ?? "",
		designationId: profile.designationId,
		effectiveDate: todayIso(),
	};
}

/** A staff member's job details with a pencil that opens an edit dialog (PUT, full replacement). Changing campus,
 * department or designation needs an "Effective from" date and is recorded as a transfer; other edits send no date.
 * Status and leaving date are read-only here - they change through Change status / Record exit. */
export function JobDetailsCard({
	profile,
	staff,
	persons,
	campuses,
	departments,
	designations,
	canEdit,
	onSaved,
}: {
	profile: StaffProfileResponse | null;
	/** The active roster, used for the "Reports to" options. */
	staff: StaffProfileResponse[];
	persons: PersonResponse[];
	campuses: CampusResponse[];
	departments: DepartmentResponse[];
	designations: DesignationResponse[];
	canEdit: boolean;
	onSaved: (profile: StaffProfileResponse) => void;
}) {
	const [open, setOpen] = useState(false);
	const [form, setForm] = useState<JobForm | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	// The current manager may have left, so they are not on the active roster; look them up so they stay selectable.
	const [extraManager, setExtraManager] = useState<StaffProfileResponse | null>(null);

	const managerId = profile?.reportingManagerId ?? null;
	useEffect(() => {
		if (managerId === null || staff.some((s) => s.id === managerId)) {
			setExtraManager(null);
			return;
		}
		let cancelled = false;
		getStaffProfile(managerId)
			.then((found) => {
				if (!cancelled) setExtraManager(found);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [managerId, staff]);

	const hasLeft = profile?.status === "RESIGNED" || profile?.status === "TERMINATED";

	function staffLabel(member: StaffProfileResponse): string {
		const person = persons.find((p) => p.id === member.personId);
		const name = person ? `${person.firstName} ${person.lastName}` : "";
		return name ? `${name} (${member.employeeCode})` : member.employeeCode;
	}

	const managerOptions = [...staff, ...(extraManager && !staff.some((s) => s.id === extraManager.id) ? [extraManager] : [])].filter(
		(s) => s.personId !== profile?.personId && s.id !== profile?.id,
	);
	const currentManager = managerOptions.find((s) => s.id === managerId);

	const campusName = campuses.find((c) => c.id === profile?.campusId)?.name ?? "";

	const assignmentChanged =
		!!profile &&
		!!form &&
		((form.campusId === "" ? null : form.campusId) !== profile.campusId ||
			(form.departmentId === "" ? null : form.departmentId) !== profile.departmentId ||
			form.designationId !== profile.designationId);

	function startEdit() {
		if (!profile) return;
		setForm(toForm(profile));
		setError(null);
		setNotice(null);
		setOpen(true);
	}

	function set<K extends keyof JobForm>(field: K, value: JobForm[K]) {
		setForm((current) => (current ? { ...current, [field]: value } : current));
	}

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		if (!profile || !form || form.designationId === "") return;
		setSubmitting(true);
		setError(null);
		try {
			const saved = await updateStaffProfile(profile.id, {
				employeeCode: form.employeeCode.trim(),
				employmentType: form.employmentType,
				dateOfJoining: form.dateOfJoining,
				reportingManagerId: form.reportingManagerId === "" ? null : form.reportingManagerId,
				campusId: form.campusId === "" ? null : form.campusId,
				departmentId: form.departmentId === "" ? null : form.departmentId,
				designationId: form.designationId,
				effectiveDate: assignmentChanged ? form.effectiveDate : null,
			});
			onSaved(saved);
			setOpen(false);
			setNotice("Job details saved.");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save job details");
		} finally {
			setSubmitting(false);
		}
	}

	const invalid =
		!form ||
		form.employeeCode.trim() === "" ||
		form.dateOfJoining === "" ||
		form.designationId === "" ||
		(assignmentChanged && form.effectiveDate === "");

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Job details</Typography>
					{canEdit && profile && (
						<Tooltip title="Edit">
							<IconButton size="small" aria-label="Edit job details" onClick={startEdit}>
								<EditIcon fontSize="small" />
							</IconButton>
						</Tooltip>
					)}
				</Box>
				{notice && (
					<Alert severity="success" onClose={() => setNotice(null)}>
						{notice}
					</Alert>
				)}
				<Grid container spacing={2}>
					<ViewField label="Staff ID" value={profile?.employeeCode} />
					<ViewField label="Designation" value={profile?.designationName} />
					<ViewField label="Department" value={profile?.departmentName} />
					<ViewField label="Campus" value={campusName} />
					<ViewField label="Employment type" value={enumLabel(profile?.employmentType)} />
					<ViewField label="Date of joining" value={profile?.dateOfJoining} />
					{profile?.dateOfLeaving && <ViewField label="Date of leaving" value={profile.dateOfLeaving} />}
					<ViewField label="Reports to" value={currentManager ? staffLabel(currentManager) : ""} />
					<ViewField label="Status" value={enumLabel(profile?.status)} />
				</Grid>
			</Stack>

			<Dialog open={open} onClose={() => setOpen(false)} component="form" onSubmit={handleSave} fullWidth maxWidth="sm">
				<DialogTitle>Edit job details</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <DialogErrorAlert>{error}</DialogErrorAlert>}
						<TextField
							label="Staff ID"
							required
							value={form?.employeeCode ?? ""}
							onChange={(e) => set("employeeCode", e.target.value)}
							slotProps={{ htmlInput: { maxLength: 30 } }}
							fullWidth
						/>
						<TextField select label="Employment type" required value={form?.employmentType ?? ""} onChange={(e) => set("employmentType", e.target.value)} fullWidth>
							{[...new Set([...(form ? [form.employmentType] : []), ...EMPLOYMENT_TYPES])].filter(Boolean).map((type) => (
								<MenuItem key={type} value={type}>
									{enumLabel(type)}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Date of joining"
							type="date"
							required
							value={form?.dateOfJoining ?? ""}
							onChange={(e) => set("dateOfJoining", e.target.value)}
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField
							select
							slotProps={SHOW_EMPTY_OPTION}
							label="Reports to"
							value={form?.reportingManagerId ?? ""}
							onChange={(e) => set("reportingManagerId", e.target.value === "" ? "" : Number(e.target.value))}
							fullWidth
						>
							<MenuItem value="">No one</MenuItem>
							{managerOptions.map((member) => (
								<MenuItem key={member.id} value={member.id}>
									{staffLabel(member)}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							slotProps={SHOW_EMPTY_OPTION}
							label="Campus"
							value={form?.campusId ?? ""}
							onChange={(e) => set("campusId", e.target.value === "" ? "" : Number(e.target.value))}
							disabled={hasLeft}
							fullWidth
						>
							<MenuItem value="">No campus</MenuItem>
							{campuses.map((campus) => (
								<MenuItem key={campus.id} value={campus.id}>
									{campus.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							slotProps={SHOW_EMPTY_OPTION}
							label="Department"
							value={form?.departmentId ?? ""}
							onChange={(e) => set("departmentId", e.target.value === "" ? "" : Number(e.target.value))}
							disabled={hasLeft}
							fullWidth
						>
							<MenuItem value="">No department</MenuItem>
							{departments.map((department) => (
								<MenuItem key={department.id} value={department.id}>
									{department.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							label="Designation"
							required
							value={form?.designationId ?? ""}
							onChange={(e) => set("designationId", e.target.value === "" ? "" : Number(e.target.value))}
							disabled={hasLeft}
							fullWidth
						>
							{designations
								.filter((d) => d.status === "ACTIVE" || d.id === profile?.designationId)
								.map((designation) => (
									<MenuItem key={designation.id} value={designation.id}>
										{designation.name}
									</MenuItem>
								))}
						</TextField>
						{assignmentChanged && (
							<TextField
								label="Effective from"
								type="date"
								required
								value={form?.effectiveDate ?? ""}
								onChange={(e) => set("effectiveDate", e.target.value)}
								helperText="Changing campus, department or designation is recorded as a transfer from this date."
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
						)}
						{hasLeft && (
							<Typography variant="body2" color="text.secondary">
								This staff member has left, so campus, department and designation can no longer be changed.
							</Typography>
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpen(false)} disabled={submitting}>
						Cancel
					</Button>
					<Button type="submit" variant="contained" disabled={submitting || invalid}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
