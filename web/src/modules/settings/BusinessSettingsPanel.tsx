import { useEffect, useMemo, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import EditIcon from "@mui/icons-material/Edit";
import Grid from "@mui/material/Grid";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { PanelTitle } from "./PanelTitle";
import { ViewField } from "./ViewField";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { ApiError } from "../../api/client";
import { getOrganisationSettings, updateOrganisationSettings, type OrganisationConfigurationResponse } from "../../api/organisationSettings";
import { listTimezones, type TimezoneResponse } from "../../api/timezones";

/** Bit 0 = Monday .. bit 6 = Sunday, matching OrganisationConfiguration.workingDaysMask
 * on the backend - a plain int, not worth a child table or JSON for 7 static days. */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function maskToDays(mask: number): boolean[] {
	return DAYS.map((_, index) => (mask & (1 << index)) !== 0);
}

function daysToMask(days: boolean[]): number {
	return days.reduce((mask, checked, index) => (checked ? mask | (1 << index) : mask), 0);
}

interface BusinessSettingsPanelProps {
	/** Fired after a successful save - the Structure setup wizard uses it to advance. */
	onSaved?: () => void;
	/** Lets a button outside the panel submit this form (the wizard's "Save and continue"). */
	formId?: string;
	/** Open straight in the editable form (the setup wizard); otherwise the panel opens read-only. */
	startInEdit?: boolean;
}

export function BusinessSettingsPanel({ onSaved, formId, startInEdit = false }: BusinessSettingsPanelProps = {}) {
	// Saving needs ORGANISATION_MANAGE; everyone else gets a read-only view of the same values.
	const canEdit = useCan("ORGANISATION_MANAGE");
	const [timezone, setTimezone] = useState("");
	const [timezones, setTimezones] = useState<TimezoneResponse[]>([]);
	const [defaultCurrency, setDefaultCurrency] = useState("");
	const [dateFormat, setDateFormat] = useState("");
	const [workingDays, setWorkingDays] = useState<boolean[]>(new Array(7).fill(false));
	const [primaryColor, setPrimaryColor] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	const [editing, setEditing] = useState(startInEdit);
	const [current, setCurrent] = useState<OrganisationConfigurationResponse | null>(null);

	function applySettings(settings: OrganisationConfigurationResponse) {
		setCurrent(settings);
		setTimezone(settings.timezone ?? "");
		setDefaultCurrency(settings.defaultCurrency ?? "");
		setDateFormat(settings.dateFormat ?? "");
		setWorkingDays(maskToDays(settings.workingDaysMask));
		setPrimaryColor(settings.primaryColor ?? "");
	}

	useEffect(() => {
		getOrganisationSettings()
			.then((settings) => {
				applySettings(settings);
				// In the setup wizard, settings that already have a timezone open read-only; Edit reopens the form.
				if (startInEdit && settings.timezone) setEditing(false);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load business settings"))
			.finally(() => setLoading(false));
		listTimezones()
			.then(setTimezones)
			.catch(() => undefined);
	// eslint-disable-next-line react-hooks/exhaustive-deps -- load once; startInEdit is fixed for the panel's lifetime
	}, []);

	// Regions in name order, but each region's own zones already arrive name-sorted from
	// the API - grouped here purely for the picker's <ListSubheader> dividers.
	const timezonesByRegion = useMemo(() => {
		const groups = new Map<string, TimezoneResponse[]>();
		for (const tz of timezones) {
			const existing = groups.get(tz.region) ?? [];
			existing.push(tz);
			groups.set(tz.region, existing);
		}
		return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [timezones]);

	function toggleDay(index: number) {
		setWorkingDays((prev) => prev.map((value, i) => (i === index ? !value : value)));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setSaved(false);
		setError(null);
		try {
			const payload = {
				timezone: timezone || null,
				defaultCurrency: defaultCurrency || null,
				dateFormat: dateFormat || null,
				workingDaysMask: daysToMask(workingDays),
				primaryColor: primaryColor || null,
			};
			await updateOrganisationSettings(payload);
			// logoUrl isn't sent (the Organisation profile owns it), so keep the loaded value.
			setCurrent({ ...payload, logoUrl: current?.logoUrl ?? null });
			setSaved(true);
			// Show what was saved in readable form, also inside the setup wizard.
			setEditing(false);
			onSaved?.();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to update business settings");
		} finally {
			setSubmitting(false);
		}
	}

	function handleCancel() {
		if (current) applySettings(current);
		setError(null);
		setSaved(false);
		setEditing(false);
	}

	if (loading) {
		return null;
	}

	if (!editing) {
		const v = current;
		const days = v ? DAYS.filter((_, i) => (v.workingDaysMask & (1 << i)) !== 0).join(", ") : "";
		return (
			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
						<PanelTitle>Business settings</PanelTitle>
						{canEdit && (
							<Tooltip title="Edit">
								<IconButton size="small" aria-label="Edit business settings" onClick={() => { setSaved(false); setEditing(true); }}>
									<EditIcon fontSize="small" />
								</IconButton>
							</Tooltip>
						)}
					</Stack>

					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Settings updated</Alert>}

					<Grid container spacing={2}>
						<ViewField label="Timezone" value={v?.timezone} />
						<ViewField label="Default currency" value={v?.defaultCurrency} />
						<ViewField label="Date format" value={v?.dateFormat} />
						<ViewField label="Primary colour" value={v?.primaryColor} />
						<ViewField label="Working days" value={days} size={{ xs: 12 }} />
					</Grid>
				</Stack>
			</Paper>
		);
	}

	return (
		<Paper component="form" id={formId} onSubmit={handleSubmit} sx={{ p: 3 }}>
			<Stack spacing={2}>
				<PanelTitle>Business settings</PanelTitle>

				{error && <Alert severity="error">{error}</Alert>}
				{saved && <Alert severity="success">Settings updated</Alert>}

				<Box sx={{ display: "flex", gap: 2 }}>
					<TextField
						select
						label="Timezone"
						value={timezone}
						onChange={(e) => setTimezone(e.target.value)}
						slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 420 } } } } } }}
						disabled={!canEdit}
						fullWidth
					>
						<MenuItem value="">Not set</MenuItem>
						{timezonesByRegion.flatMap(([region, zones]) => [
							<ListSubheader key={`header-${region}`}>{region}</ListSubheader>,
							...zones.map((tz) => (
								<MenuItem key={tz.id} value={tz.name}>
									{tz.name}
								</MenuItem>
							)),
						])}
					</TextField>
					<TextField
						label="Default currency"
						placeholder="INR"
						value={defaultCurrency}
						onChange={(e) => setDefaultCurrency(e.target.value)}
						disabled={!canEdit}
						fullWidth
					/>
				</Box>
				<Box sx={{ display: "flex", gap: 2 }}>
					<TextField
						label="Date format"
						placeholder="dd-MM-yyyy"
						value={dateFormat}
						onChange={(e) => setDateFormat(e.target.value)}
						disabled={!canEdit}
						fullWidth
					/>
					<TextField label="Primary colour" placeholder="#1976d2" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} disabled={!canEdit} fullWidth />
				</Box>

				<Box>
					<Typography variant="body2" sx={{ mb: 1 }}>
						Working days
					</Typography>
					<Box sx={{ display: "flex", flexWrap: "wrap" }}>
						{DAYS.map((day, index) => (
							<FormControlLabel
								key={day}
								control={<Checkbox checked={workingDays[index]} onChange={() => toggleDay(index)} disabled={!canEdit} />}
								label={day}
							/>
						))}
					</Box>
				</Box>

				<Can anyOf={["ORGANISATION_MANAGE"]}>
					<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
						{(!startInEdit || Boolean(current?.timezone)) && (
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
