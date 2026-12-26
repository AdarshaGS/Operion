import { useState } from "react";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { createCategory, updateCategory, type CategoryResponse, type CostType } from "../api/finance";
import { COST_TYPE_LABEL, COST_TYPES } from "./financeUtils";

/** Add, rename, retype, reorder and switch off expense categories. Each change saves straight away;
 * switching a category off keeps its old expenses (there is no delete). */
export function CategoriesDialog({
	categories,
	onChanged,
	onError,
	onClose,
}: {
	categories: CategoryResponse[];
	onChanged: () => void;
	onError: (err: unknown) => void;
	onClose: () => void;
}) {
	const [newName, setNewName] = useState("");
	const [newType, setNewType] = useState<CostType>("SHARED_FIXED");
	const [names, setNames] = useState<Record<number, string>>({});
	const sorted = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);

	async function run(action: () => Promise<unknown>) {
		try {
			await action();
		} catch (err) {
			onError(err);
		}
		onChanged();
	}

	function save(c: CategoryResponse, changes: Partial<CategoryResponse>) {
		const next = { ...c, ...changes };
		return run(() =>
			updateCategory(c.id, { name: next.name, costType: next.costType, sortOrder: next.sortOrder, active: next.active, version: c.version }),
		);
	}

	function move(index: number, delta: -1 | 1) {
		const a = sorted[index];
		const b = sorted[index + delta];
		if (!b) return;
		return run(async () => {
			await updateCategory(a.id, { name: a.name, costType: a.costType, sortOrder: b.sortOrder, active: a.active, version: a.version });
			await updateCategory(b.id, { name: b.name, costType: b.costType, sortOrder: a.sortOrder, active: b.active, version: b.version });
		});
	}

	async function add() {
		if (!newName.trim()) return;
		const nextOrder = sorted.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;
		await run(() => createCategory({ name: newName.trim(), costType: newType, sortOrder: nextOrder }));
		setNewName("");
	}

	return (
		<Dialog open onClose={onClose} fullWidth maxWidth="md">
			<DialogTitle>Manage categories</DialogTitle>
			<DialogContent>
				<Stack spacing={1.5} sx={{ pt: 1 }}>
					{sorted.map((c, i) => (
						<Stack key={c.id} direction="row" spacing={1} sx={{ alignItems: "center", opacity: c.active ? 1 : 0.5 }}>
							<TextField
								size="small"
								sx={{ flex: 1 }}
								value={names[c.id] ?? c.name}
								slotProps={{ htmlInput: { "aria-label": `Name of ${c.name}` } }}
								onChange={(e) => setNames({ ...names, [c.id]: e.target.value })}
								onBlur={() => {
									const name = (names[c.id] ?? c.name).trim();
									if (name && name !== c.name) void save(c, { name });
								}}
							/>
							<TextField
								select
								size="small"
								sx={{ width: 160 }}
								value={c.costType}
								slotProps={{ htmlInput: { "aria-label": `Type of ${c.name}` } }}
								onChange={(e) => void save(c, { costType: e.target.value as CostType })}
							>
								{COST_TYPES.map((t) => (
									<MenuItem key={t} value={t}>
										{COST_TYPE_LABEL[t]}
									</MenuItem>
								))}
							</TextField>
							<IconButton aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => void move(i, -1)}>
								<ArrowUpwardIcon fontSize="small" />
							</IconButton>
							<IconButton aria-label={`Move ${c.name} down`} disabled={i === sorted.length - 1} onClick={() => void move(i, 1)}>
								<ArrowDownwardIcon fontSize="small" />
							</IconButton>
							<Switch checked={c.active} slotProps={{ input: { "aria-label": `Active ${c.name}` } }} onChange={(e) => void save(c, { active: e.target.checked })} />
						</Stack>
					))}
					<Typography variant="subtitle2" sx={{ pt: 1 }}>
						Add a category
					</Typography>
					<Stack direction="row" spacing={1}>
						<TextField size="small" sx={{ flex: 1 }} label="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
						<TextField select size="small" sx={{ width: 160 }} label="Type" value={newType} onChange={(e) => setNewType(e.target.value as CostType)}>
							{COST_TYPES.map((t) => (
								<MenuItem key={t} value={t}>
									{COST_TYPE_LABEL[t]}
								</MenuItem>
							))}
						</TextField>
						<Button variant="outlined" onClick={() => void add()} disabled={!newName.trim()}>
							Add
						</Button>
					</Stack>
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Done</Button>
			</DialogActions>
		</Dialog>
	);
}
