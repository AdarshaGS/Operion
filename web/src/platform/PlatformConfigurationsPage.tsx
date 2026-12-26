import { Fragment, useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import Menu from "@mui/material/Menu";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { PlatformApiError } from "./api/platformClient";
import {
	listPlatformConfigurations,
	updatePlatformConfiguration,
	type PlatformConfigurationGroup,
	type PlatformConfigurationItem,
} from "./api/platformConfigurations";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";

function validate(item: PlatformConfigurationItem, value: string): string | null {
	if (item.type !== "INTEGER") return null;
	if (value.trim() === "" || !/^-?\d+$/.test(value.trim())) return "Enter a whole number";
	const n = Number(value);
	if (item.min != null && n < item.min) return `Must be at least ${item.min}`;
	if (item.max != null && n > item.max) return `Must be at most ${item.max}`;
	return null;
}

function displayValue(item: PlatformConfigurationItem, raw: string): string {
	if (item.type === "BOOLEAN") return raw === "true" ? "On" : "Off";
	return raw;
}

function ValueView({ item }: { item: PlatformConfigurationItem }) {
	if (item.type === "BOOLEAN") {
		const on = item.effectiveValue === "true";
		return <Chip size="small" label={on ? "On" : "Off"} color={on ? "success" : "default"} />;
	}
	return <Typography variant="body2" sx={{ fontWeight: 500 }}>{item.effectiveValue}</Typography>;
}

function statusText(item: PlatformConfigurationItem): string {
	if (!item.enabled) return "Default";
	return item.dateValue ? `Custom \u00B7 effective from ${item.dateValue}` : "Custom";
}

interface DialogProps {
	item: PlatformConfigurationItem;
	onClose: () => void;
	onSaved: (item: PlatformConfigurationItem) => void;
	onConflict: () => void;
}

function EditDialog({ item, onClose, onSaved, onConflict }: DialogProps) {
	const [value, setValue] = useState(item.value ?? item.effectiveValue);
	const [enabled, setEnabled] = useState(item.enabled);
	const [dateValue, setDateValue] = useState(item.dateValue ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fieldError = enabled ? validate(item, value) : null;

	async function save() {
		setError(null);
		setSaving(true);
		try {
			const updated = await updatePlatformConfiguration(item.name, {
				value,
				enabled,
				dateValue: dateValue || null,
				version: item.version,
			});
			onSaved(updated);
		} catch (err) {
			if (err instanceof PlatformApiError && err.status === 409) {
				onConflict();
			} else {
				setError(err instanceof PlatformApiError ? err.message : "Failed to save the setting");
			}
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
			<DialogTitle>{item.label ?? item.name}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ pt: 1 }}>
					<Typography variant="body2" color="text.secondary">{item.description}</Typography>
					<FormControlLabel
						control={<Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} disabled={saving} />}
						label="Use custom value"
					/>
					{!enabled && (
						<Typography variant="caption" color="text.secondary">
							Off: the default ({displayValue(item, item.defaultValue)}) applies
						</Typography>
					)}
					{item.type === "BOOLEAN" && (
						<FormControlLabel
							control={
								<Switch
									checked={value === "true"}
									onChange={(e) => setValue(String(e.target.checked))}
									disabled={saving || !enabled}
								/>
							}
							label="Value"
						/>
					)}
					{item.type === "INTEGER" && (
						<TextField
							size="small"
							type="number"
							label="Value"
							value={value}
							onChange={(e) => setValue(e.target.value)}
							disabled={saving || !enabled}
							error={fieldError !== null}
							helperText={fieldError ?? (item.min != null || item.max != null ? `Range ${item.min ?? "-"} to ${item.max ?? "-"}` : undefined)}
						/>
					)}
					{item.type === "CHOICE" && (
						<TextField
							select
							size="small"
							label="Value"
							value={value}
							onChange={(e) => setValue(e.target.value)}
							disabled={saving || !enabled}
						>
							{(item.allowedValues ?? []).map((v) => (
								<MenuItem key={v} value={v}>{v}</MenuItem>
							))}
						</TextField>
					)}
					<TextField
						size="small"
						type="date"
						label="Effective from"
						value={dateValue}
						onChange={(e) => setDateValue(e.target.value)}
						disabled={saving}
						slotProps={{ inputLabel: { shrink: true } }}
					/>
					{error && <Alert severity="error">{error}</Alert>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} disabled={saving}>Cancel</Button>
				<Button variant="contained" onClick={() => void save()} disabled={saving || fieldError !== null}>Save</Button>
			</DialogActions>
		</Dialog>
	);
}

/** System-wide platform configurations, one card per module. */
export function PlatformConfigurationsPage() {
	const [groups, setGroups] = useState<PlatformConfigurationGroup[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [menu, setMenu] = useState<{ anchor: HTMLElement; item: PlatformConfigurationItem } | null>(null);
	const [editing, setEditing] = useState<PlatformConfigurationItem | null>(null);

	const load = useCallback(async () => {
		try {
			setGroups(await listPlatformConfigurations());
			setError(null);
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to load configurations");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	function handleSaved(updated: PlatformConfigurationItem) {
		setEditing(null);
		setNotice(`${updated.label ?? updated.name} saved`);
		setGroups((current) =>
			current.map((g) => ({ ...g, items: g.items.map((i) => (i.name === updated.name ? updated : i)) })),
		);
	}

	async function handleConflict() {
		setEditing(null);
		await load();
		setNotice("Changed by someone else, reloaded");
	}

	return (
		<Stack spacing={2}>
			<PlatformPageTitle title="Configurations" />
			{error && <Alert severity="error">{error}</Alert>}
			{notice && <Alert severity="info" onClose={() => setNotice(null)}>{notice}</Alert>}
			{!loading && !error && groups.length === 0 && <Alert severity="info">No configurations are available.</Alert>}
			{groups.map((group) => (
			<Paper key={group.module} variant="outlined" sx={{ p: 3 }}>
				<Typography variant="h6" component="h2">{group.label}</Typography>
				<List disablePadding>
					{group.items.map((item, index) => (
						<Fragment key={item.name}>
							{index > 0 && <Divider component="li" />}
							<ListItem data-testid={`config-${item.name}`} disableGutters sx={{ alignItems: "flex-start", gap: 2, py: 2 }}>
								<Stack spacing={0.25} sx={{ flex: 1, minWidth: 0 }}>
									<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
										<Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{item.label ?? item.name}</Typography>
										{item.trapDoor && <Chip size="small" variant="outlined" label="Trap door" />}
									</Stack>
									<Typography variant="body2" color="text.secondary">{item.description}</Typography>
									<Typography variant="caption" color="text.disabled" sx={{ fontFamily: "monospace" }}>{item.name}</Typography>
								</Stack>
								<Stack spacing={0.5} sx={{ alignItems: "flex-end", textAlign: "right" }}>
									<ValueView item={item} />
									<Typography variant="caption" color="text.secondary">{statusText(item)}</Typography>
									{item.lastModified && (
										<Typography variant="caption" color="text.secondary">
											Last modified {new Date(item.lastModified).toLocaleString()}
										</Typography>
									)}
								</Stack>
								<IconButton
									size="small"
									aria-label={`Actions for ${item.label ?? item.name}`}
									onClick={(event) => setMenu({ anchor: event.currentTarget, item })}
								>
									<MoreVertIcon fontSize="small" />
								</IconButton>
							</ListItem>
						</Fragment>
					))}
				</List>
			</Paper>
		))}
		<Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
			<MenuItem
				onClick={() => {
					if (menu) setEditing(menu.item);
					setMenu(null);
				}}
			>
				Edit
			</MenuItem>
		</Menu>
		{editing && (
			<EditDialog
				key={`${editing.name}-${editing.version}`}
				item={editing}
				onClose={() => setEditing(null)}
				onSaved={handleSaved}
				onConflict={() => void handleConflict()}
			/>
		)}
		</Stack>
	);
}
