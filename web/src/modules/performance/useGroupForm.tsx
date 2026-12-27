import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { listDesignations } from "../../api/designations";
import { createGroup, updateGroup, type AppraisalGroup, type GroupInput, type KpiMetricConfig } from "../../api/performance";

interface GroupFormOptions {
	/** The group to change; null adds a new one. */
	group: AppraisalGroup | null;
	/** Every group, to show which designation already belongs to which, and to copy the metric list from the default group. */
	groups: AppraisalGroup[];
	onSaved: (group: AppraisalGroup) => void;
}

type DesignationOption = { id: number; name: string };

/** What a number box holds: NaN while it is empty, so an emptied box is never sent as 0. */
const typedNumber = (value: string) => (value === "" ? NaN : Number(value));
const shown = (value: number) => (Number.isNaN(value) ? "" : value);

const text = (value: number | null) => (value === null ? "" : String(value));

/**
 * Name, designations, metrics and the eligibility rules of one group, for the Add group page and the Edit dialog.
 * One Save sends everything in one call.
 */
export function useGroupForm({ group, groups, onSaved }: GroupFormOptions) {
	const isDefault = group?.isDefault ?? false;
	const [name, setName] = useState(group?.name ?? "");
	const [designations, setDesignations] = useState<DesignationOption[]>(group?.designations ?? []);
	const [designationsError, setDesignationsError] = useState(false);
	const [chosen, setChosen] = useState<number[]>(group?.designations.map((d) => d.id) ?? []);
	const [metrics, setMetrics] = useState<KpiMetricConfig[]>(() => {
		if (group) {
			return group.metrics.map((m) => ({ ...m }));
		}
		const template = groups.find((g) => g.isDefault) ?? groups[0];
		return (template?.metrics ?? []).map((m) => ({ ...m, enabled: false }));
	});
	const [minScore, setMinScore] = useState(text(group?.minScore ?? 80));
	const [minMetrics, setMinMetrics] = useState(text(group?.minMetrics ?? 1));
	const [requireRating, setRequireRating] = useState(group?.requireManagerRating ?? true);
	const [raisePercent, setRaisePercent] = useState(text(group?.raisePercent ?? null));
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	/** The group's own designations always stay in the list, so saving cannot drop one that did not load. */
	function loadDesignations() {
		const own = group?.designations ?? [];
		setDesignationsError(false);
		listDesignations()
			.then((list) => setDesignations([...own, ...list.filter((d) => d.status === "ACTIVE" && !own.some((o) => o.id === d.id))]))
			.catch(() => setDesignationsError(true));
	}

	useEffect(() => {
		if (!isDefault) {
			loadDesignations();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isDefault]);

	function owner(designationId: number): AppraisalGroup | undefined {
		return groups.find((g) => g.id !== group?.id && g.designations.some((d) => d.id === designationId));
	}

	function edit(metric: string, patch: Partial<KpiMetricConfig>) {
		setMetrics((current) => current.map((m) => (m.metric === metric ? { ...m, ...patch } : m)));
	}

	// Weight, days and the number of metrics are whole numbers; the server would cut the decimals off without saying so.
	const minMetricsValid = minMetrics !== "" && Number.isInteger(Number(minMetrics));
	const daysValid = (m: KpiMetricConfig) => !m.usesDays || m.days == null || Number.isInteger(m.days);
	const metricsFilled = metrics.every((m) => Number.isInteger(m.weight) && !Number.isNaN(m.target) && daysValid(m));
	const canSave = name.trim() !== "" && metricsFilled && minScore !== "" && minMetricsValid && !saving;

	function save() {
		const body: GroupInput = {
			name: name.trim(),
			designationIds: isDefault ? [] : chosen,
			minScore: Number(minScore),
			minMetrics: Number(minMetrics),
			requireManagerRating: requireRating,
			raisePercent: raisePercent.trim() === "" ? null : Number(raisePercent),
			metrics: metrics.map((m) => ({ metric: m.metric, enabled: m.enabled, weight: m.weight, target: m.target, days: m.usesDays ? m.days : null })),
		};
		setSaving(true);
		setError(null);
		(group ? updateGroup(group.id, body) : createGroup(body))
			.then(onSaved)
			// Keep what was typed so it can be corrected and saved again.
			.catch((err) => {
				setError(err instanceof ApiError ? err.message : "The group could not be saved");
				setSaving(false);
			});
	}

	const fields = (
		<Stack spacing={2}>
			{error && <Alert severity="error">{error}</Alert>}
			<TextField label="Group name" value={name} onChange={(e) => setName(e.target.value)} required fullWidth disabled={saving} slotProps={{ htmlInput: { maxLength: 100 } }} />
			{designationsError && (
				<Alert severity="error" action={<Button color="inherit" size="small" onClick={loadDesignations}>Retry</Button>}>The designations could not be loaded</Alert>
			)}
			{!isDefault && (
				<Autocomplete multiple options={designations} value={designations.filter((d) => chosen.includes(d.id))} disabled={saving}
					getOptionLabel={(d) => d.name}
					isOptionEqualToValue={(a, b) => a.id === b.id}
					getOptionDisabled={(d) => owner(d.id) !== undefined}
					renderOption={(props, d) => {
						const other = owner(d.id);
						return <li {...props} key={d.id}>{d.name}{other ? ` (in ${other.name})` : ""}</li>;
					}}
					onChange={(_e, list) => setChosen(list.map((d) => d.id))}
					renderInput={(params) => <TextField {...params} label="Designations" />} />
			)}

			<Typography variant="subtitle2" component="h3">Metrics</Typography>
			<Paper variant="outlined" sx={{ overflowX: "auto" }}>
				<Table size="small" aria-label="Metrics">
					<TableHead>
						<TableRow>
							<TableCell>Metric</TableCell>
							<TableCell align="center">Tracked</TableCell>
							<TableCell align="right">Weight (1-100)</TableCell>
							<TableCell align="right">Target</TableCell>
							<TableCell align="right">Days allowed</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{metrics.map((m) => (
							<TableRow key={m.metric}>
								<TableCell>
									<Typography variant="body2">{m.label}</Typography>
									<Typography variant="caption" color="text.secondary">{m.description}</Typography>
								</TableCell>
								<TableCell align="center">
									<Switch checked={m.enabled} disabled={saving} onChange={(e) => edit(m.metric, { enabled: e.target.checked })} slotProps={{ input: { "aria-label": `Track ${m.label}` } }} />
								</TableCell>
								<TableCell align="right">
									<TextField size="small" type="number" value={shown(m.weight)} error={!Number.isInteger(m.weight)} sx={{ width: 90 }} disabled={saving}
										slotProps={{ htmlInput: { "aria-label": `${m.label} weight` } }}
										onChange={(e) => edit(m.metric, { weight: typedNumber(e.target.value) })} />
								</TableCell>
								<TableCell align="right">
									{m.kind === "OUTCOME" ? (
										<Typography variant="caption" color="text.secondary">vs previous period</Typography>
									) : (
										<TextField size="small" type="number" value={shown(m.target)} error={Number.isNaN(m.target)} sx={{ width: 100 }} disabled={saving}
											helperText={m.unit === "PERCENT" ? "%" : "per 30 days"}
											slotProps={{ htmlInput: { "aria-label": `${m.label} target` } }}
											onChange={(e) => edit(m.metric, { target: typedNumber(e.target.value) })} />
									)}
								</TableCell>
								<TableCell align="right">
									{m.usesDays && (
										<TextField size="small" type="number" value={m.days ?? ""} error={!daysValid(m)} sx={{ width: 90 }} disabled={saving}
											slotProps={{ htmlInput: { "aria-label": `${m.label} days allowed` } }}
											onChange={(e) => edit(m.metric, { days: e.target.value === "" ? null : Number(e.target.value) })} />
									)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</Paper>

			<Typography variant="subtitle2" component="h3">Eligible for a raise when</Typography>
			<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
				<TextField label="Minimum score (%)" type="number" value={minScore} onChange={(e) => setMinScore(e.target.value)} disabled={saving} fullWidth />
				<TextField label="Minimum metrics with a score" type="number" value={minMetrics} onChange={(e) => setMinMetrics(e.target.value)} error={!minMetricsValid} helperText={minMetricsValid ? undefined : "Enter a whole number"} disabled={saving} fullWidth />
				<TextField label="Suggested raise (%)" type="number" value={raisePercent} onChange={(e) => setRaisePercent(e.target.value)} disabled={saving} fullWidth />
			</Stack>
			<FormControlLabel control={<Switch checked={requireRating} disabled={saving} onChange={(e) => setRequireRating(e.target.checked)} />} label="Manager rating needed" />
		</Stack>
	);
	return { fields, saving, canSave, save };
}
