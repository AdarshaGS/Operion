import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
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
import { Can } from "../../auth/Can";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { getTdsSettings, getTdsSlabs, saveTdsSettings, saveTdsSlabs, type TdsRegime, type TdsSettings, type TdsSlab } from "../../api/payrollTds";
import { money } from "./format";

export const TDS_UNVERIFIED_BANNER =
	"Every income-tax slab, deduction, rebate and rate here is an unverified default for convenience. Confirm each number with your CA before enabling TDS.";
export const TDS_LIMITATIONS =
	"Limits of this calculation: marginal relief on the 87A rebate is not applied, and employee PF and other deductions are not subtracted automatically. For the old regime, include them in the staff member's declared amount.";

function firstOfCurrentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function currentFinancialYear(): number {
	const now = new Date();
	return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
}

/**
 * Monthly income tax deducted at source. Off until an admin turns it on; every default number is unverified, so the banner and the
 * limitations note are always visible. Saving adds an effective-dated version of the settings; slabs are kept per financial year and regime.
 */
export function TdsSection() {
	return (
		<Stack spacing={2}>
			<TdsSettingsForm />
			<TdsSlabEditor />
		</Stack>
	);
}

function TdsSettingsForm() {
	const [settings, setSettings] = useState<TdsSettings | null>(null);
	const [effectiveMonth, setEffectiveMonth] = useState(firstOfCurrentMonth());
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["PAYROLL_MANAGE"]);

	useEffect(() => {
		getTdsSettings()
			.then(setSettings)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the TDS settings"));
	}, []);

	if (!settings) {
		return error ? <Alert severity="error">{error}</Alert> : null;
	}

	function patch(change: Partial<TdsSettings>) {
		setSaved(false);
		setSettings((current) => (current ? { ...current, ...change } : current));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!settings) return;
		setError(null);
		setBusy(true);
		try {
			const { effectiveFrom: _from, financialYearStart: _fy, versions: _v, ...rest } = settings;
			setSettings(await saveTdsSettings({ ...rest, effectiveFrom: `${effectiveMonth}-01` }));
			setSaved(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the TDS settings");
		} finally {
			setBusy(false);
		}
	}

	const field = (label: string, key: keyof TdsSettings, helper?: string) => {
		const value = settings[key] as number;
		return (
			<TextField
				label={label}
				type="number"
				size="small"
				value={Number.isNaN(value) ? "" : value}
				onChange={(e) => patch({ [key]: e.target.value === "" ? Number.NaN : Number(e.target.value) } as Partial<TdsSettings>)}
				disabled={!canManage}
				helperText={helper}
				slotProps={{ htmlInput: { min: 0, step: "any" } }}
				sx={{ minWidth: 200 }}
			/>
		);
	};

	return (
		<Paper sx={{ p: 3 }}>
			<form onSubmit={handleSubmit}>
				<Stack spacing={2}>
					<Typography variant="h6">Income tax (TDS)</Typography>
					<Alert severity="warning">{TDS_UNVERIFIED_BANNER}</Alert>
					<Typography variant="body2" color="text.secondary">
						{TDS_LIMITATIONS}
					</Typography>
					<Typography variant="body2" color="text.secondary">
						{settings.effectiveFrom
							? `Showing the latest version, effective from ${settings.effectiveFrom}.`
							: "Nothing has been saved yet: TDS is off and the numbers below are the built-in defaults."}
					</Typography>
					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Saved. It applies to payroll months from {effectiveMonth}-01.</Alert>}
					<TextField
						label="Effective from"
						type="month"
						size="small"
						value={effectiveMonth}
						onChange={(e) => setEffectiveMonth(e.target.value)}
						disabled={!canManage}
						required
						slotProps={{ inputLabel: { shrink: true } }}
						sx={{ maxWidth: 220 }}
					/>
					<FormControlLabel
						control={<Switch checked={settings.tdsEnabled} onChange={(e) => patch({ tdsEnabled: e.target.checked })} disabled={!canManage} />}
						label="Deduct income tax (TDS)"
					/>
					<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", rowGap: 2 }}>
						{field("Standard deduction, new regime", "newRegimeStandardDeduction")}
						{field("Standard deduction, old regime", "oldRegimeStandardDeduction")}
						{field("87A rebate limit, new regime", "rebate87aNewLimit", "Rebate applies when taxable income is at or below this")}
						{field("87A rebate maximum, new regime", "rebate87aNewMax")}
						{field("87A rebate limit, old regime", "rebate87aOldLimit")}
						{field("87A rebate maximum, old regime", "rebate87aOldMax")}
						{field("Cess (%)", "cessRate")}
						{field("Rate without PAN (%)", "noPanRate", "Tax is the higher of the normal tax and this share of income")}
					</Stack>
					<Can anyOf={["PAYROLL_MANAGE"]}>
						<Stack direction="row">
							<Button type="submit" variant="contained" disabled={busy}>
								Save TDS settings
							</Button>
						</Stack>
					</Can>
				</Stack>
			</form>
		</Paper>
	);
}

function TdsSlabEditor() {
	const [regime, setRegime] = useState<TdsRegime>("NEW");
	const [yearText, setYearText] = useState(String(currentFinancialYear()));
	const [rows, setRows] = useState<TdsSlab[]>([]);
	const [loading, setLoading] = useState(false);
	const [loadFailed, setLoadFailed] = useState(false);
	const [showValidation, setShowValidation] = useState(false);
	const [persisted, setPersisted] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["PAYROLL_MANAGE"]);

	const yearNumber = Number(yearText);
	const year = yearText.trim() !== "" && Number.isInteger(yearNumber) && yearNumber >= 2000 && yearNumber <= 2100 ? yearNumber : null;

	useEffect(() => {
		setRows([]);
		setSaved(false);
		setShowValidation(false);
		if (year === null) {
			setLoading(false);
			setLoadFailed(true);
			return;
		}
		let cancelled = false;
		setLoading(true);
		setLoadFailed(false);
		getTdsSlabs(regime, year)
			.then((result) => {
				if (cancelled) return;
				setRows(result.slabs);
				setPersisted(result.saved);
				setError(null);
			})
			.catch((err) => {
				if (cancelled) return;
				setLoadFailed(true);
				setError(err instanceof ApiError ? err.message : "Failed to load the income-tax slabs");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [regime, year]);

	const invalidRows = rows.some((row) => !Number.isFinite(row.minIncome) || !Number.isFinite(row.rate) || (row.maxIncome !== null && !Number.isFinite(row.maxIncome)));

	function update(index: number, change: Partial<TdsSlab>) {
		setSaved(false);
		setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));
	}

	async function handleSave() {
		if (year === null) return;
		if (invalidRows) {
			setShowValidation(true);
			return;
		}
		setError(null);
		try {
			const result = await saveTdsSlabs(year, regime, rows);
			setRows(result.slabs);
			setPersisted(true);
			setSaved(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the slabs");
		}
	}

	const parse = (value: string): number | null => (value === "" ? null : Number(value));
	const parseRequired = (value: string): number => (value === "" ? Number.NaN : Number(value));
	const show = (value: number) => (Number.isNaN(value) ? "" : value);

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Typography variant="h6">Income-tax slabs</Typography>
				<Alert severity="warning">
					These slabs are unverified defaults: confirm every limit and rate with your CA. Each band taxes the income above its "from" up to its "up to" limit
					(blank = no limit) at its rate. A financial year without slabs uses the latest earlier year that has them.
				</Alert>
				<Stack direction="row" spacing={2}>
					<TextField select size="small" label="Regime" value={regime} onChange={(e) => setRegime(e.target.value as TdsRegime)} sx={{ minWidth: 160 }}>
						<MenuItem value="NEW">New regime</MenuItem>
						<MenuItem value="OLD">Old regime</MenuItem>
					</TextField>
					<TextField
						size="small"
						type="number"
						label="Financial year starting April"
						value={yearText}
						onChange={(e) => setYearText(e.target.value)}
						error={year === null}
						helperText={year === null ? "Enter a year between 2000 and 2100" : undefined}
						slotProps={{ htmlInput: { min: 2000, max: 2100 } }}
						sx={{ maxWidth: 240 }}
					/>
				</Stack>
				{error && <Alert severity="error">{error}</Alert>}
				{!persisted && <Alert severity="info">No slabs are saved for this year yet: the built-in defaults are shown. Save them to confirm.</Alert>}
				{showValidation && invalidRows && <Alert severity="error">Every slab needs a "from income" and a rate. Fill the empty fields or remove the slab.</Alert>}
					{saved && <Alert severity="success">Slabs saved.</Alert>}
				<Table size="small">
					<TableHead>
						<TableRow>
							<TableCell>From income</TableCell>
							<TableCell>Up to income (blank = no limit)</TableCell>
							<TableCell>Rate (%)</TableCell>
							{canManage && <TableCell />}
						</TableRow>
					</TableHead>
					<TableBody>
						{rows.map((row, index) => (
							<TableRow key={index}>
								{canManage ? (
									<>
										<TableCell>
											<TextField size="small" type="number" value={show(row.minIncome)} onChange={(e) => update(index, { minIncome: parseRequired(e.target.value) })} />
										</TableCell>
										<TableCell>
											<TextField size="small" type="number" value={row.maxIncome ?? ""} onChange={(e) => update(index, { maxIncome: parse(e.target.value) })} />
										</TableCell>
										<TableCell>
											<TextField size="small" type="number" value={show(row.rate)} onChange={(e) => update(index, { rate: parseRequired(e.target.value) })} />
										</TableCell>
										<TableCell>
											<Button size="small" onClick={() => setRows((current) => current.filter((_r, i) => i !== index))}>
												Remove
											</Button>
										</TableCell>
									</>
								) : (
									<>
										<TableCell>{money(row.minIncome)}</TableCell>
										<TableCell>{row.maxIncome === null ? "No limit" : money(row.maxIncome)}</TableCell>
										<TableCell>{row.rate}</TableCell>
									</>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
				<Can anyOf={["PAYROLL_MANAGE"]}>
					<Stack direction="row" spacing={2}>
						<Button onClick={() => setRows((current) => [...current, { minIncome: 0, maxIncome: null, rate: 0 }])}>Add slab</Button>
						<Button variant="contained" onClick={handleSave} disabled={loading || loadFailed}>
							Save slabs
						</Button>
					</Stack>
				</Can>
			</Stack>
		</Paper>
	);
}
