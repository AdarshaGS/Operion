import { useCallback, useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
	getOrganisationBillingProfile,
	updateOrganisationBillingProfile,
	type OrganisationBillingProfile,
} from "../api/billingProfile";
import { PlatformApiError } from "../api/platformClient";
import { INDIAN_STATES, normaliseGstin, stateFromGstin, validateGstin, validatePincode } from "./gstin";
import { StaleVersionAlert } from "./StaleVersionAlert";

type Form = Record<Exclude<keyof OrganisationBillingProfile, "organisationId" | "version">, string>;

const EMPTY: Form = {
	legalName: "",
	addressLine1: "",
	addressLine2: "",
	city: "",
	stateCode: "",
	pincode: "",
	gstin: "",
	contactName: "",
	contactEmail: "",
	contactPhone: "",
	poNumber: "",
};

function toForm(p: OrganisationBillingProfile | null): Form {
	const form = { ...EMPTY };
	if (p) {
		for (const key of Object.keys(EMPTY) as (keyof Form)[]) form[key] = p[key] ?? "";
	}
	return form;
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="body2">{value ? value : "\u2014"}</Typography>
		</Box>
	);
}

export function OrganisationBillingProfilePanel({ organisationId }: { organisationId: number }) {
	const [form, setForm] = useState<Form>(EMPTY);
	const [profile, setProfile] = useState<OrganisationBillingProfile | null>(null);
	const [editing, setEditing] = useState(false);
	const [version, setVersion] = useState<number | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [stale, setStale] = useState(false);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);
	const [showErrors, setShowErrors] = useState(false);

	const load = useCallback(() => {
		setLoading(true);
		setError(null);
		setStale(false);
		getOrganisationBillingProfile(organisationId)
			.then((p) => {
				setProfile(p);
				setForm(toForm(p));
				setVersion(p?.version ?? null);
			})
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load billing profile"))
			.finally(() => setLoading(false));
	}, [organisationId]);

	useEffect(load, [load]);

	function set(key: keyof Form, value: string) {
		setSaved(false);
		setForm((f) => ({ ...f, [key]: value }));
	}

	function setGstin(value: string) {
		setSaved(false);
		setForm((f) => {
			const derived = stateFromGstin(value);
			return { ...f, gstin: value, stateCode: f.stateCode === "" && derived ? derived : f.stateCode };
		});
	}

	const errors = {
		gstin: validateGstin(form.gstin, form.stateCode || null),
		pincode: validatePincode(form.pincode),
	};
	const hasErrors = Object.values(errors).some(Boolean);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setShowErrors(true);
		setError(null);
		setSaved(false);
		if (hasErrors) return;
		setSaving(true);
		try {
			const updated = await updateOrganisationBillingProfile(organisationId, {
				...form,
				gstin: normaliseGstin(form.gstin) || null,
				version,
			});
			setProfile(updated);
			setForm(toForm(updated));
			setVersion(updated.version);
			setSaved(true);
			setEditing(false);
		} catch (err) {
			if (err instanceof PlatformApiError && err.status === 409) setStale(true);
			else setError(err instanceof PlatformApiError ? err.message : "Failed to save billing profile");
		} finally {
			setSaving(false);
		}
	}

	function startEdit() {
		setSaved(false);
		setShowErrors(false);
		setError(null);
		setStale(false);
		setForm(toForm(profile));
		setEditing(true);
	}

	function cancelEdit() {
		setForm(toForm(profile));
		setShowErrors(false);
		setError(null);
		setStale(false);
		setEditing(false);
	}

	const text = (key: keyof Form, label: string, extra: { helperText?: string; error?: string | null } = {}) => (
		<TextField
			label={label}
			value={form[key]}
			onChange={(e) => set(key, e.target.value)}
			size="small"
			fullWidth
			error={showErrors && !!extra.error}
			helperText={showErrors && extra.error ? extra.error : extra.helperText}
		/>
	);

	if (loading) return <Typography color="text.secondary">Loading billing profile...</Typography>;

	if (!editing) {
		const state = INDIAN_STATES.find((s) => s.code === profile?.stateCode);
		const address = [profile?.addressLine1, profile?.addressLine2, profile?.city, state?.name].filter(Boolean).join(", ");
		const addressText = address && profile?.pincode ? `${address} \u2013 ${profile.pincode}` : address || profile?.pincode || "";
		return (
			<Paper variant="outlined" sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
						<Typography variant="h6">Billing profile</Typography>
						{profile && (
							<Button variant="outlined" size="small" startIcon={<EditOutlinedIcon />} onClick={startEdit} aria-label="Edit billing profile">
								Edit
							</Button>
						)}
					</Stack>
					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Billing profile saved.</Alert>}
					{profile ? (
						<>
							<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" }, gap: 2 }}>
								<Detail label="Legal name" value={profile.legalName} />
								<Detail label="Address" value={addressText} />
								<Detail label="State" value={state ? `${state.name} (${state.code})` : profile.stateCode} />
								<Detail label="GSTIN" value={profile.gstin} />
								<Detail label="PO number" value={profile.poNumber} />
								<Detail label="Contact name" value={profile.contactName} />
								<Detail label="Contact email" value={profile.contactEmail} />
								<Detail label="Contact phone" value={profile.contactPhone} />
							</Box>
							<Typography variant="caption" color="text.secondary">
								Changes apply to invoices issued from now on. Issued invoices keep the details printed on them.
							</Typography>
						</>
					) : (
						<Stack spacing={2} sx={{ alignItems: "flex-start" }}>
							<Typography color="text.secondary">No billing profile yet. Add one so invoices can be issued.</Typography>
							<Button variant="contained" onClick={startEdit}>
								Add billing profile
							</Button>
						</Stack>
					)}
				</Stack>
			</Paper>
		);
	}

	return (
		<Paper variant="outlined" sx={{ p: 3 }} component="form" onSubmit={handleSubmit}>
			<Stack spacing={2}>
				<Typography variant="h6">Billing profile</Typography>
				<Typography variant="body2" color="text.secondary">
					Details printed on this school's GST invoices. GSTIN is optional - leave it blank for an unregistered customer.
				</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				{stale && <StaleVersionAlert onReload={load} />}
				{saved && <Alert severity="success">Billing profile saved.</Alert>}
				{text("legalName", "Legal name")}
				{text("addressLine1", "Address line 1")}
				{text("addressLine2", "Address line 2")}
				<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
					{text("city", "City")}
					<TextField
						select
						label="State"
						value={form.stateCode}
						onChange={(e) => set("stateCode", e.target.value)}
						size="small"
						fullWidth
					>
						<MenuItem value="">Not set</MenuItem>
						{INDIAN_STATES.map((s) => (
							<MenuItem key={s.code} value={s.code}>
								{s.code} - {s.name}
							</MenuItem>
						))}
					</TextField>
					{text("pincode", "Pincode", { error: errors.pincode })}
				</Stack>
				<TextField
					label="GSTIN"
					value={form.gstin}
					onChange={(e) => setGstin(e.target.value)}
					size="small"
					fullWidth
					error={showErrors && !!errors.gstin}
					helperText={showErrors && errors.gstin ? errors.gstin : "Optional. The state is filled from the first two digits."}
				/>
				<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
					{text("contactName", "Contact name")}
					{text("contactEmail", "Contact email")}
					{text("contactPhone", "Contact phone")}
				</Stack>
				{text("poNumber", "PO number")}
				<Stack direction="row" spacing={1}>
					<Button type="submit" variant="contained" disabled={saving}>
						Save
					</Button>
					<Button variant="text" onClick={cancelEdit} disabled={saving}>
						Cancel
					</Button>
				</Stack>
				<Typography variant="caption" color="text.secondary">
					Changes apply to invoices issued from now on. Issued invoices keep the details printed on them.
				</Typography>
			</Stack>
		</Paper>
	);
}
