import { useState, type FormEvent } from "react";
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
import { ApiError } from "../../api/client";
import { GENDER_OPTIONS, updatePerson, type PersonResponse } from "../../api/persons";

interface PersonForm {
	firstName: string;
	lastName: string;
	dateOfBirth: string;
	gender: string;
	email: string;
	phone: string;
	address: string;
}

function toForm(person: PersonResponse): PersonForm {
	return {
		firstName: person.firstName,
		lastName: person.lastName,
		dateOfBirth: person.dateOfBirth ?? "",
		gender: person.gender ?? "",
		email: person.email ?? "",
		phone: person.phone ?? "",
		address: person.address ?? "",
	};
}

/** A person's personal details with a pencil that opens an edit dialog. updatePerson is a PATCH where null means
 * "leave unchanged" and "" means "clear", so cleared email/phone/address/gender are sent as "". A saved date of birth
 * cannot be cleared through this API, so the field is required once one is on file. `contactLabelPrefix` lets a page
 * that also shows a login email/phone say "Contact email" here. */
export function PersonalDetailsCard({
	person,
	canEdit,
	onSaved,
	contactLabelPrefix = "",
	fallbackAddress,
}: {
	person: PersonResponse | null;
	canEdit: boolean;
	onSaved: (person: PersonResponse) => void;
	contactLabelPrefix?: string;
	fallbackAddress?: string | null;
}) {
	const [open, setOpen] = useState(false);
	const [form, setForm] = useState<PersonForm | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const emailLabel = `${contactLabelPrefix}${contactLabelPrefix ? "email" : "Email"}`;
	const phoneLabel = `${contactLabelPrefix}${contactLabelPrefix ? "phone" : "Phone"}`;

	function startEdit() {
		if (!person) return;
		setForm(toForm(person));
		setError(null);
		setNotice(null);
		setOpen(true);
	}

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		if (!person || !form) return;
		setSubmitting(true);
		setError(null);
		try {
			const saved = await updatePerson(person.id, {
				firstName: form.firstName.trim(),
				lastName: form.lastName.trim(),
				// A saved date of birth cannot be cleared; null leaves it unchanged.
				dateOfBirth: form.dateOfBirth || null,
				gender: form.gender,
				email: form.email.trim(),
				phone: form.phone.trim(),
				address: form.address.trim(),
			});
			onSaved(saved);
			setOpen(false);
			setNotice("Personal details saved.");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save personal details");
		} finally {
			setSubmitting(false);
		}
	}

	function set(field: keyof PersonForm, value: string) {
		setForm((current) => (current ? { ...current, [field]: value } : current));
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Personal details</Typography>
					{canEdit && person && (
						<Tooltip title="Edit">
							<IconButton size="small" aria-label="Edit personal details" onClick={startEdit}>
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
					<ViewField label="Name" value={person ? `${person.firstName} ${person.lastName}` : ""} />
					<ViewField label="Date of birth" value={person?.dateOfBirth} />
					<ViewField label="Gender" value={person?.gender} />
					<ViewField label={emailLabel} value={person?.email} />
					<ViewField label={phoneLabel} value={person?.phone} />
					<ViewField label="Address" value={person?.address ?? fallbackAddress} />
				</Grid>
			</Stack>

			<Dialog open={open} onClose={() => setOpen(false)} component="form" onSubmit={handleSave} fullWidth maxWidth="sm">
				<DialogTitle>Edit personal details</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <DialogErrorAlert>{error}</DialogErrorAlert>}
						<TextField label="First name" required value={form?.firstName ?? ""} onChange={(e) => set("firstName", e.target.value)} fullWidth />
						<TextField label="Last name" required value={form?.lastName ?? ""} onChange={(e) => set("lastName", e.target.value)} fullWidth />
						<TextField
							label="Date of birth"
							type="date"
							required={!!person?.dateOfBirth}
							helperText={person?.dateOfBirth ? "A saved date of birth can be changed but not removed." : undefined}
							value={form?.dateOfBirth ?? ""}
							onChange={(e) => set("dateOfBirth", e.target.value)}
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField select label="Gender" value={form?.gender ?? ""} onChange={(e) => set("gender", e.target.value)} fullWidth>
							<MenuItem value="">—</MenuItem>
							{GENDER_OPTIONS.map((g) => (
								<MenuItem key={g} value={g}>
									{g}
								</MenuItem>
							))}
						</TextField>
						<TextField label={emailLabel} value={form?.email ?? ""} onChange={(e) => set("email", e.target.value)} fullWidth />
						<TextField label={phoneLabel} value={form?.phone ?? ""} onChange={(e) => set("phone", e.target.value)} fullWidth />
						<TextField label="Address" value={form?.address ?? ""} onChange={(e) => set("address", e.target.value)} fullWidth multiline minRows={2} />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setOpen(false)} disabled={submitting}>
						Cancel
					</Button>
					<Button type="submit" variant="contained" disabled={submitting || !form || form.firstName.trim() === "" || form.lastName.trim() === ""}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
