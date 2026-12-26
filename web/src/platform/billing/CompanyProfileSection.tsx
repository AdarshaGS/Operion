import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { getCompanyProfile, updateCompanyProfile, type CompanyProfile } from "../api/billingProfile";
import { PlatformApiError } from "../api/platformClient";
import {
	INDIAN_STATES,
	normaliseGstin,
	previewNumberFormat,
	stateFromGstin,
	validateGstin,
	validateIfsc,
	validatePan,
	validatePincode,
} from "./gstin";
import { StaleVersionAlert } from "./StaleVersionAlert";

const MAX_LOGO_BYTES = 200 * 1024;

type Form = {
	[K in keyof CompanyProfile]: K extends "version" ? number | null : string;
};

function toForm(p: CompanyProfile): Form {
	return {
		legalName: p.legalName ?? "",
		tradeName: p.tradeName ?? "",
		addressLine1: p.addressLine1 ?? "",
		addressLine2: p.addressLine2 ?? "",
		city: p.city ?? "",
		stateCode: p.stateCode ?? "",
		pincode: p.pincode ?? "",
		gstin: p.gstin ?? "",
		pan: p.pan ?? "",
		bankName: p.bankName ?? "",
		bankAccountNumber: p.bankAccountNumber ?? "",
		bankIfsc: p.bankIfsc ?? "",
		bankBranch: p.bankBranch ?? "",
		logoDataUri: p.logoDataUri ?? "",
		invoiceNumberFormat: p.invoiceNumberFormat ?? "",
		creditNoteNumberFormat: p.creditNoteNumberFormat ?? "",
		defaultSac: p.defaultSac ?? "",
		defaultGstRate: p.defaultGstRate == null ? "" : String(p.defaultGstRate),
		paymentTermsDays: String(p.paymentTermsDays ?? ""),
		invoiceFooter: p.invoiceFooter ?? "",
		version: p.version,
	};
}

function nullIfBlank(value: string): string | null {
	return value.trim() === "" ? null : value.trim();
}

function Group({ title, children }: { title: string; children: ReactNode }) {
	return (
		<Stack spacing={2}>
			<Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
				{title}
			</Typography>
			{children}
		</Stack>
	);
}

function DetailGrid({ children }: { children: ReactNode }) {
	return <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" }, gap: 2 }}>{children}</Box>;
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
				{value ? value : "\u2014"}
			</Typography>
		</Box>
	);
}

export function CompanyProfileSection() {
	const [form, setForm] = useState<Form | null>(null);
	const [savedForm, setSavedForm] = useState<Form | null>(null);
	const [editing, setEditing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [stale, setStale] = useState(false);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);
	const [showErrors, setShowErrors] = useState(false);

	const load = useCallback(() => {
		setError(null);
		setStale(false);
		getCompanyProfile()
			.then((p) => {
				setForm(toForm(p));
				setSavedForm(toForm(p));
			})
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load company profile"));
	}, []);

	useEffect(load, [load]);

	if (!form) {
		return error ? <Alert severity="error">{error}</Alert> : <Typography color="text.secondary">Loading company profile...</Typography>;
	}

	const current = form;
	const set = (key: keyof Form, value: string) => {
		setSaved(false);
		setForm({ ...current, [key]: value });
	};
	const setGstin = (value: string) => {
		setSaved(false);
		const derived = stateFromGstin(value);
		setForm({ ...current, gstin: value, stateCode: current.stateCode === "" && derived ? derived : current.stateCode });
	};

	const invoicePreview = previewNumberFormat(current.invoiceNumberFormat);
	const creditPreview = previewNumberFormat(current.creditNoteNumberFormat);
	const errors: Record<string, string | null | undefined> = {
		gstin: validateGstin(current.gstin, current.stateCode || null, current.pan || null),
		pan: validatePan(current.pan),
		bankIfsc: validateIfsc(current.bankIfsc),
		pincode: validatePincode(current.pincode),
		invoiceNumberFormat: invoicePreview.error,
		creditNoteNumberFormat: creditPreview.error,
		defaultGstRate:
			current.defaultGstRate !== "" && !(Number(current.defaultGstRate) >= 0 && Number(current.defaultGstRate) <= 100)
				? "GST rate must be between 0 and 100"
				: null,
		paymentTermsDays: current.paymentTermsDays !== "" && !(Number(current.paymentTermsDays) >= 0) ? "Must be 0 or more days" : null,
	};
	const hasErrors = Object.values(errors).some(Boolean);

	function handleLogo(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		if (!["image/png", "image/jpeg"].includes(file.type)) {
			setError("Logo must be a PNG or JPEG image");
			return;
		}
		if (file.size > MAX_LOGO_BYTES) {
			setError("Logo must be 200 KB or smaller");
			return;
		}
		setError(null);
		const reader = new FileReader();
		reader.onload = () => set("logoDataUri", String(reader.result));
		reader.readAsDataURL(file);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setShowErrors(true);
		setError(null);
		setSaved(false);
		if (hasErrors) return;
		setSaving(true);
		try {
			const updated = await updateCompanyProfile({
				legalName: nullIfBlank(current.legalName),
				tradeName: nullIfBlank(current.tradeName),
				addressLine1: nullIfBlank(current.addressLine1),
				addressLine2: nullIfBlank(current.addressLine2),
				city: nullIfBlank(current.city),
				stateCode: nullIfBlank(current.stateCode),
				pincode: nullIfBlank(current.pincode),
				gstin: nullIfBlank(normaliseGstin(current.gstin)),
				pan: nullIfBlank(current.pan.toUpperCase()),
				bankName: nullIfBlank(current.bankName),
				bankAccountNumber: nullIfBlank(current.bankAccountNumber),
				bankIfsc: nullIfBlank(current.bankIfsc.toUpperCase()),
				bankBranch: nullIfBlank(current.bankBranch),
				logoDataUri: nullIfBlank(current.logoDataUri),
				invoiceNumberFormat: current.invoiceNumberFormat.trim(),
				creditNoteNumberFormat: current.creditNoteNumberFormat.trim(),
				defaultSac: nullIfBlank(current.defaultSac),
				defaultGstRate: current.defaultGstRate === "" ? null : Number(current.defaultGstRate),
				paymentTermsDays: Number(current.paymentTermsDays || 0),
				invoiceFooter: nullIfBlank(current.invoiceFooter),
				version: current.version,
			});
			setForm(toForm(updated));
			setSavedForm(toForm(updated));
			setSaved(true);
			setEditing(false);
		} catch (err) {
			if (err instanceof PlatformApiError && err.status === 409) setStale(true);
			else setError(err instanceof PlatformApiError ? err.message : "Failed to save company profile");
		} finally {
			setSaving(false);
		}
	}

	const field = (key: keyof Form, label: string, helperText?: string, onValue: (v: string) => void = (v) => set(key, v)) => (
		<TextField
			label={label}
			value={current[key] ?? ""}
			onChange={(e) => onValue(e.target.value)}
			size="small"
			fullWidth
			error={showErrors && !!errors[key]}
			helperText={showErrors && errors[key] ? errors[key] : helperText}
		/>
	);

	const isSet = !!(savedForm && (savedForm.legalName.trim() || savedForm.gstin.trim()));

	function startEdit() {
		setSaved(false);
		setShowErrors(false);
		setError(null);
		setStale(false);
		if (savedForm) setForm(savedForm);
		setEditing(true);
	}

	function cancelEdit() {
		if (savedForm) setForm(savedForm);
		setShowErrors(false);
		setError(null);
		setStale(false);
		setEditing(false);
	}

	if (!editing) {
		const v = savedForm ?? current;
		const state = INDIAN_STATES.find((s) => s.code === v.stateCode);
		const address = [v.addressLine1, v.addressLine2, v.city, state?.name].filter(Boolean).join(", ");
		const addressText = address && v.pincode ? `${address} \u2013 ${v.pincode}` : address || v.pincode;
		return (
			<Paper variant="outlined" sx={{ p: 3, maxWidth: 800 }}>
				<Stack spacing={3}>
					<Stack direction="row" sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
						<Typography variant="h6">Company profile (GST invoicing)</Typography>
						{isSet && (
							<Button variant="outlined" size="small" startIcon={<EditOutlinedIcon />} onClick={startEdit} aria-label="Edit company details">
								Edit
							</Button>
						)}
					</Stack>
					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Company profile saved.</Alert>}
					{isSet ? (
						<>
							<Group title="Business">
								<DetailGrid>
									<Detail label="Legal name" value={v.legalName} />
									<Detail label="Trade name" value={v.tradeName} />
									<Box>
										<Typography variant="caption" color="text.secondary">
											Logo
										</Typography>
										{v.logoDataUri ? (
											<Box component="img" src={v.logoDataUri} alt="Company logo" sx={{ display: "block", maxHeight: 56, maxWidth: 160 }} />
										) : (
											<Typography variant="body2">{"\u2014"}</Typography>
										)}
									</Box>
								</DetailGrid>
							</Group>
							<Group title="Address">
								<DetailGrid>
									<Detail label="Address" value={addressText} />
									<Detail label="State" value={state ? `${state.name} (${state.code})` : v.stateCode} />
								</DetailGrid>
							</Group>
							<Group title="Tax">
								<DetailGrid>
									<Detail label="GSTIN" value={v.gstin} />
									<Detail label="PAN" value={v.pan} />
									<Detail label="Default SAC" value={v.defaultSac} />
									<Detail label="Default GST rate (%)" value={v.defaultGstRate} />
								</DetailGrid>
							</Group>
							<Group title="Bank">
								<DetailGrid>
									<Detail label="Bank name" value={v.bankName} />
									<Detail label="Account number" value={v.bankAccountNumber} />
									<Detail label="IFSC" value={v.bankIfsc} />
									<Detail label="Branch" value={v.bankBranch} />
								</DetailGrid>
							</Group>
							<Group title="Invoice settings">
								<DetailGrid>
									<Detail label="Invoice number format" value={v.invoiceNumberFormat} />
									<Detail label="Credit note number format" value={v.creditNoteNumberFormat} />
									<Detail label="Payment terms (days)" value={v.paymentTermsDays} />
								</DetailGrid>
								<Detail label="Invoice footer" value={v.invoiceFooter} />
							</Group>
							<Typography variant="caption" color="text.secondary">
								Changes apply to invoices issued from now on. Issued invoices keep the details printed on them.
							</Typography>
						</>
					) : (
						<Stack spacing={2} sx={{ alignItems: "flex-start" }}>
							<Typography color="text.secondary">Company details not set</Typography>
							<Button variant="contained" onClick={startEdit}>
								Add company details
							</Button>
						</Stack>
					)}
				</Stack>
			</Paper>
		);
	}

	return (
		<Paper variant="outlined" sx={{ p: 3, maxWidth: 800 }} component="form" onSubmit={handleSubmit}>
			<Stack spacing={3}>
				<Typography variant="h6">Company profile (GST invoicing)</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				{stale && <StaleVersionAlert onReload={load} />}
				{saved && <Alert severity="success">Company profile saved.</Alert>}

				<Group title="Business">
					{field("legalName", "Legal name")}
					{field("tradeName", "Trade name")}
					<Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
						{current.logoDataUri ? (
							<Box component="img" src={current.logoDataUri} alt="Logo preview" sx={{ maxHeight: 56, maxWidth: 160 }} />
						) : (
							<Typography variant="body2" color="text.secondary">
								No logo
							</Typography>
						)}
						<Button component="label" size="small" variant="outlined">
							Upload logo
							<input hidden type="file" accept="image/png,image/jpeg" aria-label="Logo file" onChange={handleLogo} />
						</Button>
						{current.logoDataUri && (
							<Button size="small" color="error" onClick={() => set("logoDataUri", "")}>
								Remove logo
							</Button>
						)}
						<Typography variant="caption" color="text.secondary">
							PNG or JPEG, up to 200 KB
						</Typography>
					</Stack>
				</Group>

				<Group title="Address">
					{field("addressLine1", "Address line 1")}
					{field("addressLine2", "Address line 2")}
					<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
						{field("city", "City")}
						<TextField
							select
							label="State"
							value={current.stateCode}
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
						{field("pincode", "Pincode")}
					</Stack>
				</Group>

				<Group title="Tax">
					<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
						<Box sx={{ flex: 1 }}>{field("gstin", "GSTIN", "The state is filled from the first two digits if empty", setGstin)}</Box>
						<Box sx={{ flex: 1 }}>{field("pan", "PAN")}</Box>
					</Stack>
					<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
						{field("defaultSac", "Default SAC", "Confirm with your CA - used as the default on every invoice line")}
						{field("defaultGstRate", "Default GST rate (%)")}
					</Stack>
				</Group>

				<Group title="Bank">
					{field("bankName", "Bank name")}
					<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
						{field("bankAccountNumber", "Account number")}
						{field("bankIfsc", "IFSC")}
						{field("bankBranch", "Branch")}
					</Stack>
				</Group>

				<Group title="Invoice settings">
					<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
						{field(
							"invoiceNumberFormat",
							"Invoice number format",
							invoicePreview.sample ? `Next invoice will look like ${invoicePreview.sample}` : "Use {FY} and {SEQ:n}, e.g. OP/{FY}/{SEQ:4}",
						)}
						{field(
							"creditNoteNumberFormat",
							"Credit note number format",
							creditPreview.sample ? `Next credit note will look like ${creditPreview.sample}` : "Use {FY} and {SEQ:n}",
						)}
					</Stack>
					{field("paymentTermsDays", "Payment terms (days)")}
					<TextField
						label="Invoice footer"
						value={current.invoiceFooter}
						onChange={(e) => set("invoiceFooter", e.target.value)}
						size="small"
						fullWidth
						multiline
						minRows={2}
					/>
				</Group>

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
