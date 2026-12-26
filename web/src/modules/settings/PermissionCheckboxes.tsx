import { useMemo, useState, type ReactNode } from "react";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import Divider from "@mui/material/Divider";
import FormGroup from "@mui/material/FormGroup";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import SearchIcon from "@mui/icons-material/Search";
import type { PermissionResponse } from "../../api/permissions";

function groupByModule(permissions: PermissionResponse[]): Map<string, PermissionResponse[]> {
	const groups = new Map<string, PermissionResponse[]>();
	for (const permission of permissions) {
		const existing = groups.get(permission.module) ?? [];
		existing.push(permission);
		groups.set(permission.module, existing);
	}
	return groups;
}

/** The permission picker. Renders its own header row - `heading` on the left, a search box and a
 * "More options" menu (expand/collapse, show only selected, module filter) on the right - so the
 * caller can put it as the first row of a single card. `children` (e.g. a role's name fields) render
 * between the header and the list. Search and filters only change what is shown; `selected` is
 * never touched by them. */
export function PermissionCheckboxes({
	permissions,
	selected,
	onToggle,
	heading,
	children,
}: {
	permissions: PermissionResponse[];
	selected: Set<string>;
	onToggle: (code: string) => void;
	heading?: ReactNode;
	children?: ReactNode;
}) {
	const grouped = useMemo(() => groupByModule(permissions), [permissions]);

	// Auto-expand only modules that already have a permission checked when the editor
	// opens (63 permissions across 15 modules is too many to show fully expanded) -
	// captured once on mount, not re-derived as the user toggles checkboxes, so a
	// section doesn't jump shut/open under their cursor while they're working in it.
	const [expanded, setExpanded] = useState<Set<string>>(() => {
		const initial = new Set<string>();
		for (const [module, modulePermissions] of grouped) {
			if (modulePermissions.some((permission) => selected.has(permission.code))) {
				initial.add(module);
			}
		}
		return initial;
	});
	const [search, setSearch] = useState("");
	const [onlySelected, setOnlySelected] = useState(false);
	const [moduleFilter, setModuleFilter] = useState<Set<string>>(new Set());
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

	function toggleExpanded(module: string) {
		setExpanded((prev) => {
			const next = new Set(prev);
			if (next.has(module)) next.delete(module);
			else next.add(module);
			return next;
		});
	}

	function toggleModuleFilter(module: string) {
		setModuleFilter((prev) => {
			const next = new Set(prev);
			if (next.has(module)) next.delete(module);
			else next.add(module);
			return next;
		});
	}

	const query = search.trim().toLowerCase();
	const searching = query !== "";
	const visibleGroups = useMemo(() => {
		const result: [string, PermissionResponse[]][] = [];
		for (const [module, modulePermissions] of grouped) {
			if (moduleFilter.size > 0 && !moduleFilter.has(module)) continue;
			const matches = modulePermissions.filter((permission) => {
				if (onlySelected && !selected.has(permission.code)) return false;
				if (searching && !`${permission.code} ${permission.description}`.toLowerCase().includes(query)) return false;
				return true;
			});
			if (matches.length > 0) result.push([module, matches]);
		}
		return result;
	}, [grouped, moduleFilter, onlySelected, selected, searching, query]);

	const allExpanded = grouped.size > 0 && expanded.size === grouped.size;

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
				<Box sx={{ display: "flex", alignItems: "center", flexGrow: 1, minWidth: 0 }}>{heading}</Box>
				<TextField
					size="small"
					placeholder="Search permissions"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					slotProps={{
						htmlInput: { "aria-label": "Search permissions" },
						input: {
							startAdornment: (
								<InputAdornment position="start">
									<SearchIcon fontSize="small" />
								</InputAdornment>
							),
						},
					}}
					sx={{ width: 260 }}
				/>
				<IconButton aria-label="More options" onClick={(event) => setMenuAnchor(event.currentTarget)}>
					<MoreVertIcon />
				</IconButton>
				<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
					<MenuItem
						onClick={() => {
							setExpanded(allExpanded ? new Set() : new Set(grouped.keys()));
							setMenuAnchor(null);
						}}
					>
						<ListItemText>{allExpanded ? "Collapse all" : "Expand all"}</ListItemText>
					</MenuItem>
					<MenuItem role="menuitemcheckbox" aria-checked={onlySelected} onClick={() => setOnlySelected((prev) => !prev)}>
						<ListItemIcon>{onlySelected && <CheckIcon fontSize="small" />}</ListItemIcon>
						<ListItemText>Show only selected</ListItemText>
					</MenuItem>
					<Divider />
					<ListSubheader sx={{ lineHeight: "32px" }}>Module</ListSubheader>
					<MenuItem role="menuitemcheckbox" aria-checked={moduleFilter.size === 0} onClick={() => setModuleFilter(new Set())}>
						<ListItemIcon>{moduleFilter.size === 0 && <CheckIcon fontSize="small" />}</ListItemIcon>
						<ListItemText>All modules</ListItemText>
					</MenuItem>
					{[...grouped.keys()].map((module) => (
						<MenuItem key={module} role="menuitemcheckbox" aria-checked={moduleFilter.has(module)} onClick={() => toggleModuleFilter(module)}>
							<ListItemIcon>{moduleFilter.has(module) && <CheckIcon fontSize="small" />}</ListItemIcon>
							<ListItemText sx={{ textTransform: "capitalize" }}>{module}</ListItemText>
						</MenuItem>
					))}
				</Menu>
			</Box>
			{children}
			<Stack spacing={1}>
				{visibleGroups.length === 0 && (
					<Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
						No permissions match
					</Typography>
				)}
				{visibleGroups.map(([module, modulePermissions]) => {
					const selectedCount = (grouped.get(module) ?? []).filter((permission) => selected.has(permission.code)).length;
					return (
						<Accordion
							key={module}
							expanded={searching || expanded.has(module)}
							onChange={() => toggleExpanded(module)}
							disableGutters
							variant="outlined"
							sx={{ "&:before": { display: "none" } }}
						>
							<AccordionSummary expandIcon={<ExpandMoreIcon />}>
								<Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%", pr: 1 }}>
									<Typography variant="subtitle2" sx={{ textTransform: "capitalize", flexGrow: 1 }}>
										{module}
									</Typography>
									{selectedCount > 0 && <Chip label={`${selectedCount} selected`} size="small" />}
								</Box>
							</AccordionSummary>
							<AccordionDetails>
								<FormGroup>
									{modulePermissions.map((permission) => (
										<FormControlLabel
											key={permission.code}
											control={
												<Checkbox checked={selected.has(permission.code)} onChange={() => onToggle(permission.code)} size="small" />
											}
											label={`${permission.code} — ${permission.description}`}
										/>
									))}
								</FormGroup>
							</AccordionDetails>
						</Accordion>
					);
				})}
			</Stack>
		</Stack>
	);
}
