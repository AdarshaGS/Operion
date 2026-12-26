import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import EditIcon from "@mui/icons-material/Edit";
import Grid from "@mui/material/Grid";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { LogoPreview } from "../../components/LogoPreview";
import { PanelTitle } from "./PanelTitle";
import { ViewField } from "./ViewField";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { ApiError } from "../../api/client";
import {
	getOrganisationProfile,
	updateOrganisationProfile,
	type OrganisationProfileResponse,
} from "../../api/organisationProfile";

/** Organisation Profile (GitHub #141) - name/legal name, logo, primary contact, address,
 * and tax/legal identifier. Distinct from Business settings (timezone/currency/working
 * days) even though logo lives on the same underlying record - one field, two forms that
 * can both reach it, no duplicated storage. */
interface OrganisationProfilePanelProps {
	/** Fired after a successful save - the Structure setup wizard uses it to advance. */
	onSaved?: () => void;
	/** Lets a button outside the panel submit this form (the wizard's "Save and continue"). */
	formId?: string;
	/** Open straight in the editable form (the setup wizard); otherwise the panel opens read-only. */
	startInEdit?: boolean;
}

/** Mirrors the setup wizard's profile requirement: primary contact name and email. */
function isProfileComplete(profile: OrganisationProfileResponse | null): boolean {
	return Boolean(profile?.primaryContactName?.trim() && profile?.primaryContactEmail?.trim());
}

export function OrganisationProfilePanel({ onSaved, formId, startInEdit = false }: OrganisationProfilePanelProps = {}) {
	// Saving needs ORGANISATION_MANAGE; everyone else gets a read-only view of the same values.
	const canEdit = useCan("ORGANISATION_MANAGE");
	const [name, setName] = useState("");
	const [legalName, setLegalName] = useState("");
	const [logoUrl, setLogoUrl] = useState("");
	const [primaryContactName, setPrimaryContactName] = useState("");
	const [primaryContactEmail, setPrimaryContactEmail] = useState("");
	const [primaryContactPhone, setPrimaryContactPhone] = useState("");
	const [addressLine1, setAddressLine1] = useState("");
	const [addressLine2, setAddressLine2] = useState("");
	const [city, setCity] = useState("");
	const [state, setState] = useState("");
	const [country, setCountry] = useState("");
	const [pincode, setPincode] = useState("");
	const [taxIdentifier, setTaxIdentifier] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [editing, setEditing] = useState(startInEdit);
	const [current, setCurrent] = useState<OrganisationProfileResponse | null>(null);

	function applyProfile(profile: OrganisationProfileResponse) {
		setCurrent(profile);
		setName(profile.name ?? "");
		setLegalName(profile.legalName ?? "");
		setLogoUrl(profile.logoUrl ?? "");
		setPrimaryContactName(profile.primaryContactName ?? "");
		setPrimaryContactEmail(profile.primaryContactEmail ?? "");
		setPrimaryContactPhone(profile.primaryContactPhone ?? "");
		setAddressLine1(profile.addressLine1 ?? "");
		setAddressLine2(profile.addressLine2 ?? "");
		setCity(profile.city ?? "");
		setState(profile.state ?? "");
		setCountry(profile.country ?? "");
		setPincode(profile.pincode ?? "");
		setTaxIdentifier(profile.taxIdentifier ?? "");
	}

	useEffect(() => {
		getOrganisationProfile()
			.then((profile) => {
				applyProfile(profile);
				// In the setup wizard, a profile that is already filled in opens read-only; Edit reopens the form.
				if (startInEdit && isProfileComplete(profile)) setEditing(false);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load organisation profile"))
			.finally(() => setLoading(false));
	// eslint-disable-next-line react-hooks/exhaustive-deps -- load once; startInEdit is fixed for the panel's lifetime
	}, []);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setSaved(false);
		setError(null);
		try {
			const payload = {
				name,
				legalName: legalName,
				logoUrl: logoUrl,
				primaryContactName: primaryContactName,
				primaryContactEmail: primaryContactEmail,
				primaryContactPhone: primaryContactPhone,
				addressLine1: addressLine1,
				addressLine2: addressLine2,
				city: city,
				state: state,
				country: country,
				pincode: pincode,
				taxIdentifier: taxIdentifier,
			};
			await updateOrganisationProfile(payload);
			setCurrent(payload);
			setSaved(true);
			// Show what was saved in readable form, also inside the setup wizard.
			setEditing(false);
			onSaved?.();
		} catch (err) {
			setError(
				err instanceof ApiError
					? err.message
					: `Failed to update organisation profile${err instanceof Error && err.message ? `: ${err.message}` : ""}`,
			);
		} finally {
			setSubmitting(false);
		}
	}

	function handleCancel() {
		if (current) applyProfile(current);
		setError(null);
		setSaved(false);
		setEditing(false);
	}

	if (loading) {
		return null;
	}

	if (!editing) {
		const v = current;
		return (
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
						<PanelTitle>Organisation profile</PanelTitle>
						{canEdit && (
							<Tooltip title="Edit">
								<IconButton size="small" aria-label="Edit organisation profile" onClick={() => { setSaved(false); setEditing(true); }}>
									<EditIcon fontSize="small" />
								</IconButton>
							</Tooltip>
						)}
					</Stack>

					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Profile updated</Alert>}

					<Grid container spacing={2}>
						<ViewField label="Organisation name" value={v?.name} />
						<ViewField label="Legal name" value={v?.legalName} />
						<ViewField
							label="Logo"
							size={{ xs: 12 }}
							value={
								v?.logoUrl ? <LogoPreview key={v.logoUrl} url={v.logoUrl} /> : null
							}
						/>
					</Grid>

					<Typography variant="subtitle2" sx={{ mt: 1 }}>
						Primary contact
					</Typography>
					<Grid container spacing={2}>
						<ViewField label="Contact name" value={v?.primaryContactName} size={{ xs: 12, sm: 4 }} />
						<ViewField label="Contact email" value={v?.primaryContactEmail} size={{ xs: 12, sm: 4 }} />
						<ViewField label="Contact phone" value={v?.primaryContactPhone} size={{ xs: 12, sm: 4 }} />
					</Grid>

					<Typography variant="subtitle2" sx={{ mt: 1 }}>
						Address
					</Typography>
					<Grid container spacing={2}>
						<ViewField label="Address line 1" value={v?.addressLine1} size={{ xs: 12 }} />
						<ViewField label="Address line 2" value={v?.addressLine2} size={{ xs: 12 }} />
						<ViewField label="City" value={v?.city} size={{ xs: 12, sm: 3 }} />
						<ViewField label="State" value={v?.state} size={{ xs: 12, sm: 3 }} />
						<ViewField label="Country" value={v?.country} size={{ xs: 12, sm: 3 }} />
						<ViewField label="Pincode" value={v?.pincode} size={{ xs: 12, sm: 3 }} />
					</Grid>

					<Grid container spacing={2}>
						<ViewField label="Legal / tax identifier" value={v?.taxIdentifier} size={{ xs: 12 }} />
					</Grid>
				</Stack>
			</Paper>
		);
	}

	return (
		<Paper component="form" id={formId} onSubmit={handleSubmit} sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PanelTitle>Organisation profile</PanelTitle>

				{error && <Alert severity="error">{error}</Alert>}
				{saved && <Alert severity="success">Profile updated</Alert>}

				<Box sx={{ display: "flex", gap: 2 }}>
					<TextField label="Organisation name" value={name} onChange={(e) => setName(e.target.value)} required disabled={!canEdit} fullWidth />
					<TextField label="Legal name" value={legalName} onChange={(e) => setLegalName(e.target.value)} disabled={!canEdit} fullWidth />
				</Box>
				<TextField label="Logo URL" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} disabled={!canEdit} fullWidth />

				<Typography variant="subtitle2" sx={{ mt: 1 }}>
					Primary contact
				</Typography>
				<Box sx={{ display: "flex", gap: 2 }}>
					<TextField label="Contact name" value={primaryContactName} onChange={(e) => setPrimaryContactName(e.target.value)} disabled={!canEdit} fullWidth />
					<TextField
						label="Contact email"
						type="email"
						value={primaryContactEmail}
						onChange={(e) => setPrimaryContactEmail(e.target.value)}
						disabled={!canEdit}
						fullWidth
					/>
					<TextField label="Contact phone" value={primaryContactPhone} onChange={(e) => setPrimaryContactPhone(e.target.value)} disabled={!canEdit} fullWidth />
				</Box>

				<Typography variant="subtitle2" sx={{ mt: 1 }}>
					Address
				</Typography>
				<TextField label="Address line 1" value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} disabled={!canEdit} fullWidth />
				<TextField label="Address line 2" value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} disabled={!canEdit} fullWidth />
				<Box sx={{ display: "flex", gap: 2 }}>
					<TextField label="City" value={city} onChange={(e) => setCity(e.target.value)} disabled={!canEdit} fullWidth />
					<TextField label="State" value={state} onChange={(e) => setState(e.target.value)} disabled={!canEdit} fullWidth />
					<TextField label="Country" value={country} onChange={(e) => setCountry(e.target.value)} disabled={!canEdit} fullWidth />
					<TextField label="Pincode" value={pincode} onChange={(e) => setPincode(e.target.value)} disabled={!canEdit} fullWidth />
				</Box>

				<TextField
					label="Legal / tax identifier"
					placeholder="GSTIN, PAN, or equivalent"
					value={taxIdentifier}
					onChange={(e) => setTaxIdentifier(e.target.value)}
					disabled={!canEdit}
					fullWidth
				/>

				<Can anyOf={["ORGANISATION_MANAGE"]}>
					<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
						{(!startInEdit || isProfileComplete(current)) && (
							<Button variant="outlined" onClick={handleCancel} disabled={submitting}>
								Cancel
							</Button>
						)}
						<Button type="submit" variant="contained" disabled={submitting}>
							{submitting ? "Saving..." : "Save"}
						</Button>
					</Box>
				</Can>
			</Stack>
		</Paper>
	);
}
