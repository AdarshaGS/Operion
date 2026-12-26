import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { PanelTitle } from "./PanelTitle";
import { useCan } from "../../auth/useCan";
import { ApiError } from "../../api/client";
import {
	listGlobalConfigurations,
	updateGlobalConfiguration,
	type GlobalConfigurationItem,
} from "../../api/globalConfigurations";

function moduleTitle(module: string): string {
	return module ? module.charAt(0).toUpperCase() + module.slice(1) : "General";
}

export function GlobalConfigurationsPanel() {
	const canEdit = useCan("ORGANISATION_MANAGE");
	const [items, setItems] = useState<GlobalConfigurationItem[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [menu, setMenu] = useState<{ anchor: HTMLElement; item: GlobalConfigurationItem } | null>(null);
	const [editing, setEditing] = useState<GlobalConfigurationItem | null>(null);
	const [draft, setDraft] = useState(false);
	const [toast, setToast] = useState<{ severity: "success" | "error"; message: string } | null>(null);

	useEffect(() => {
		listGlobalConfigurations()
			.then(setItems)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load global configurations"))
			.finally(() => setLoading(false));
	}, []);

	const grouped = useMemo(() => {
		const map = new Map<string, GlobalConfigurationItem[]>();
		for (const item of items) {
			map.set(item.module, [...(map.get(item.module) ?? []), item]);
		}
		return [...map.entries()];
	}, [items]);

	function closeMenu() {
		setMenu(null);
	}

	function openEdit(item: GlobalConfigurationItem) {
		setEditing(item);
		setDraft(item.value === "true");
		closeMenu();
	}

	async function save() {
		if (!editing) return;
		const item = editing;
		setSaving(true);
		try {
			const updated = await updateGlobalConfiguration(item.key, String(draft));
			setItems((current) => current.map((i) => (i.key === item.key ? updated : i)));
			setToast({ severity: "success", message: `${item.label} updated` });
			setEditing(null);
		} catch (err) {
			setToast({ severity: "error", message: err instanceof ApiError ? err.message : "Failed to update the setting" });
		} finally {
			setSaving(false);
		}
	}

	if (loading) {
		return null;
	}

	return (
		<Stack spacing={2}>
			<PanelTitle>Global configurations</PanelTitle>
			{error && <Alert severity="error">{error}</Alert>}
			{!error && items.length === 0 && <Alert severity="info">No configurations are available.</Alert>}
			{grouped.map(([module, group]) => (
				<Paper key={module} sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Typography variant="subtitle1" component="h2">{moduleTitle(module)}</Typography>
						{group.map((item) => (
							<Stack key={item.key} direction="row" spacing={1} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
								<Stack spacing={0.5}>
									<Typography variant="body1">{item.label}</Typography>
									<Typography variant="body2" color="text.secondary">
										{item.description}
									</Typography>
									<Typography variant="body2">{item.value === "true" ? "On" : "Off"}</Typography>
									<Typography variant="caption" color="text.secondary">
										Default: {item.defaultValue === "true" ? "on" : "off"}
									</Typography>
								</Stack>
								{canEdit && (
									<IconButton aria-label={`Actions for ${item.label}`} size="small" onClick={(e) => setMenu({ anchor: e.currentTarget, item })}>
										<MoreVertIcon fontSize="small" />
									</IconButton>
								)}
							</Stack>
						))}
					</Stack>
				</Paper>
			))}
			<Menu anchorEl={menu?.anchor ?? null} open={menu !== null} onClose={closeMenu}>
				<MenuItem onClick={() => menu && openEdit(menu.item)}>Edit</MenuItem>
			</Menu>
			<Dialog open={editing !== null} onClose={() => !saving && setEditing(null)} fullWidth maxWidth="sm">
				<DialogTitle>{editing?.label}</DialogTitle>
				<DialogContent>
					<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
						{editing?.description}
					</Typography>
					<FormControlLabel control={<Switch checked={draft} onChange={(e) => setDraft(e.target.checked)} disabled={saving} />} label={draft ? "On" : "Off"} />
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setEditing(null)} disabled={saving}>
						Cancel
					</Button>
					<Button variant="contained" onClick={save} disabled={saving}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
			<Snackbar open={toast !== null} autoHideDuration={4000} onClose={() => setToast(null)}>
				{toast ? (
					<Alert severity={toast.severity} onClose={() => setToast(null)} variant="filled">
						{toast.message}
					</Alert>
				) : undefined}
			</Snackbar>
		</Stack>
	);
}
