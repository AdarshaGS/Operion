import { useEffect, useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { CompactFilterBar } from "../../components/CompactFilterBar";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";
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

const onOff = (value: string) => (value === "true" ? "On" : "Off");

export function GlobalConfigurationsPanel() {
	const canEdit = useCan("ORGANISATION_MANAGE");
	const [items, setItems] = useState<GlobalConfigurationItem[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [moduleFilter, setModuleFilter] = useState("");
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

	const modules = useMemo(() => [...new Set(items.map((item) => item.module))].sort((a, b) => moduleTitle(a).localeCompare(moduleTitle(b))), [items]);
	// The setting's place in the server's fixed list, so filtering does not renumber it. Not the database row id: a setting
	// still on its default has no row.
	const ids = useMemo(() => new Map(items.map((item, index) => [item.key, index + 1])), [items]);
	const term = search.trim().toLowerCase();
	const visible = items.filter(
		(item) =>
			(moduleFilter === "" || item.module === moduleFilter) &&
			(term === "" || [item.label, item.description, moduleTitle(item.module)].some((text) => text.toLowerCase().includes(term))),
	);

	function clearFilters() {
		setSearch("");
		setModuleFilter("");
	}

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
			<Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1 }}>
				<PanelTitle>Global configurations</PanelTitle>
				{items.length > 0 && (
					<CompactFilterBar
						iconOnly
						inlineFilters
						searchValue={search}
						onSearchChange={setSearch}
						searchLabel="Search configurations"
						activeFilters={moduleFilter ? [{ key: "module", label: `Module: ${moduleTitle(moduleFilter)}`, onDelete: () => setModuleFilter("") }] : []}
						onClearAll={clearFilters}
					>
						<TextField select size="small" label="Module" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} sx={{ minWidth: 170 }} slotProps={SHOW_EMPTY_OPTION}>
							<MenuItem value="">All modules</MenuItem>
							{modules.map((module) => (
								<MenuItem key={module} value={module}>
									{moduleTitle(module)}
								</MenuItem>
							))}
						</TextField>
					</CompactFilterBar>
				)}
			</Box>
			{error && <Alert severity="error">{error}</Alert>}
			{!error && items.length === 0 && <Alert severity="info">No configurations are available.</Alert>}
			{items.length > 0 && (
				<TableContainer component={Paper}>
					<Table aria-label="Global configurations">
						<TableHead>
							<TableRow>
								<TableCell>ID</TableCell>
								<TableCell>Setting</TableCell>
								<TableCell>Module</TableCell>
								<TableCell sx={{ width: 140 }}>Value</TableCell>
								<TableCell>Default</TableCell>
								{canEdit && <TableCell />}
							</TableRow>
						</TableHead>
						<TableBody>
							{visible.map((item) => (
								<TableRow key={item.key} hover>
									<TableCell>{ids.get(item.key)}</TableCell>
									<TableCell>
										<Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
											<Typography variant="body2" sx={{ fontWeight: 600 }}>
												{item.label}
											</Typography>
											<Tooltip describeChild enterTouchDelay={0} leaveTouchDelay={6000} title={item.description}>
												<IconButton size="small" color="info" aria-label={`About ${item.label}`}>
													<InfoOutlinedIcon fontSize="small" />
												</IconButton>
											</Tooltip>
										</Stack>
									</TableCell>
									<TableCell>{moduleTitle(item.module)}</TableCell>
									<TableCell>
										{editing?.key === item.key ? (
											<Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
												<Switch
													size="small"
													checked={draft}
													onChange={(e) => setDraft(e.target.checked)}
													disabled={saving}
													autoFocus
													slotProps={{ input: { "aria-label": `Value of ${item.label}` } }}
												/>
												<Typography variant="body2">{draft ? "On" : "Off"}</Typography>
											</Stack>
										) : (
											<Chip size="small" label={onOff(item.value)} color={item.value === "true" ? "success" : "default"} />
										)}
									</TableCell>
									<TableCell>{onOff(item.defaultValue)}</TableCell>
									{canEdit && (
										<TableCell align="right" sx={{ width: 170, whiteSpace: "nowrap" }}>
											{editing?.key === item.key ? (
												<>
													<Button size="small" onClick={() => setEditing(null)} disabled={saving}>
														Cancel
													</Button>
													<Button size="small" variant="contained" onClick={save} disabled={saving || String(draft) === item.value} sx={{ ml: 1 }}>
														Save
													</Button>
												</>
											) : (
												<IconButton aria-label={`Actions for ${item.label}`} size="small" disabled={saving} onClick={(e) => setMenu({ anchor: e.currentTarget, item })}>
													<MoreVertIcon fontSize="small" />
												</IconButton>
											)}
										</TableCell>
									)}
								</TableRow>
							))}
							{visible.length === 0 && (
								<TableRow>
									<TableCell colSpan={canEdit ? 6 : 5} align="center" sx={{ py: 4 }}>
										No configurations match your search or filter.
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</TableContainer>
			)}
			<Menu anchorEl={menu?.anchor ?? null} open={menu !== null} onClose={closeMenu}>
				<MenuItem onClick={() => menu && openEdit(menu.item)}>Edit</MenuItem>
			</Menu>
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
