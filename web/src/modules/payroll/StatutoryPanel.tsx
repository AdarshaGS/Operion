import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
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
import { listPersons, type PersonResponse } from "../../api/persons";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import {
	getPtSlabs,
	getStaffStatutory,
	getStatutorySettings,
	listStaffStatutory,
	savePtSlabs,
	saveStaffStatutory,
	saveStatutorySettings,
	type PtSlab,
	type PtSlabs,
	type StaffStatutory,
	type StatutorySettings,
} from "../../api/payrollStatutory";
import { money } from "./format";
import { TdsSection } from "./TdsSection";

export const UNVERIFIED_BANNER = "Rates are defaults for convenience and have not been verified. Confirm with your CA before enabling.";

function firstOfCurrentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

/** An <input type="month"> value (yyyy-mm) from a first-of-month date and back. */
const toMonthInput = (date: string) => date.slice(0, 7);
const fromMonthInput = (month: string) => `${month}-01`;

/**
 * Statutory deductions (PF, ESI, Professional Tax). Everything is off until an admin turns it on, and every default rate
 * is unverified: the banner is always visible. Saving adds an effective-dated version; payslips of earlier months keep
 * the settings that applied then (a correction run recomputes from the settings in force for its month).
 */
export function StatutoryPanel() {
	return (
		<Stack spacing={2}>
			<Alert severity="warning">{UNVERIFIED_BANNER}</Alert>
			<SettingsSection />
			<PtSlabSection />
			<TdsSection />
			<StaffSection />
		</Stack>
	);
}

function SettingsSection() {
	const [settings, setSettings] = useState<StatutorySettings | null>(null);
	const [effectiveMonth, setEffectiveMonth] = useState(toMonthInput(firstOfCurrentMonth()));
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["PAYROLL_MANAGE"]);

	useEffect(() => {
		getStatutorySettings()
			.then(setSettings)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the statutory settings"));
	}, []);

	if (!settings) {
		return error ? <Alert severity="error">{error}</Alert> : null;
	}

	function patch(change: Partial<StatutorySettings>) {
		setSaved(false);
		setSettings((current) => (current ? { ...current, ...change } : current));
	}

	function num(value: string): number {
		return value === "" ? Number.NaN : Number(value);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!settings) return;
		setError(null);
		setBusy(true);
		try {
			const { effectiveFrom: _from, ptSlabsConfigured: _c, defaultStates: _d, versions: _v, ...rest } = settings;
			setSettings(await saveStatutorySettings({ ...rest, effectiveFrom: fromMonthInput(effectiveMonth) }));
			setSaved(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the statutory settings");
		} finally {
			setBusy(false);
		}
	}

	const field = (label: string, value: number, key: keyof StatutorySettings, helper?: string) => (
		<TextField
			label={label}
			type="number"
			size="small"
			value={Number.isNaN(value) ? "" : value}
			onChange={(e) => patch({ [key]: num(e.target.value) } as Partial<StatutorySettings>)}
			disabled={!canManage}
			helperText={helper}
			slotProps={{ htmlInput: { min: 0, step: "any" } }}
			sx={{ minWidth: 200 }}
		/>
	);

	return (
		<Paper sx={{ p: 3 }}>
			<form onSubmit={handleSubmit}>
				<Stack spacing={2}>
					<Typography variant="h6">Statutory settings</Typography>
					<Typography variant="body2" color="text.secondary">
						{settings.effectiveFrom
							? `Showing the latest version, effective from ${settings.effectiveFrom}.`
							: "Nothing has been saved yet: all statutory deductions are off."}{" "}
						Employer PF and ESI are recorded on each payslip as information and never reduce net pay.
					</Typography>
					{error && <Alert severity="error">{error}</Alert>}
					{saved && <Alert severity="success">Saved. It applies to payroll months from {fromMonthInput(effectiveMonth)}.</Alert>}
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
						control={<Switch checked={settings.pfEnabled} onChange={(e) => patch({ pfEnabled: e.target.checked })} disabled={!canManage} />}
						label="Provident Fund (PF)"
					/>
					<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", rowGap: 2 }}>
						{field("Employee rate (%)", settings.pfEmployeeRate, "pfEmployeeRate")}
						{field("Employer rate (%)", settings.pfEmployerRate, "pfEmployerRate")}
						{field("Wage ceiling", settings.pfWageCeiling, "pfWageCeiling")}
						<FormControlLabel
							control={<Switch checked={settings.pfCapAtCeiling} onChange={(e) => patch({ pfCapAtCeiling: e.target.checked })} disabled={!canManage} />}
							label="Cap PF wage at the ceiling"
						/>
					</Stack>

					<FormControlLabel
						control={<Switch checked={settings.esiEnabled} onChange={(e) => patch({ esiEnabled: e.target.checked })} disabled={!canManage} />}
						label="Employees' State Insurance (ESI)"
					/>
					<Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", rowGap: 2 }}>
						{field("Employee rate (%)", settings.esiEmployeeRate, "esiEmployeeRate", "Rounded up to the next rupee")}
						{field("Employer rate (%)", settings.esiEmployerRate, "esiEmployerRate")}
						{field("Wage threshold", settings.esiWageThreshold, "esiWageThreshold", "Applies when the full monthly gross is at or below this")}
					</Stack>

					<FormControlLabel
						control={<Switch checked={settings.ptEnabled} onChange={(e) => patch({ ptEnabled: e.target.checked })} disabled={!canManage} />}
						label="Professional Tax (PT)"
					/>
					<TextField
						select
						size="small"
						label="PT state"
						value={settings.ptState ?? ""}
						onChange={(e) => patch({ ptState: e.target.value === "" ? null : e.target.value })}
						disabled={!canManage}
						helperText="One state per organisation. Choosing a state the first time copies its default slabs (unverified) for you to review."
						sx={{ maxWidth: 320 }}
					>
						<MenuItem value="">(none)</MenuItem>
						{[...new Set([...settings.defaultStates, ...(settings.ptState ? [settings.ptState] : [])])].map((state) => (
							<MenuItem key={state} value={state}>
								{state}
							</MenuItem>
						))}
					</TextField>
					{settings.ptEnabled && settings.ptState && !settings.ptSlabsConfigured && (
						<Alert severity="warning">No slabs are set up for {settings.ptState}, so no Professional Tax will be deducted. Add them below.</Alert>
					)}
					<Can anyOf={["PAYROLL_MANAGE"]}>
						<Stack direction="row">
							<Button type="submit" variant="contained" disabled={busy}>
								Save settings
							</Button>
						</Stack>
					</Can>
				</Stack>
			</form>
		</Paper>
	);
}

function PtSlabSection() {
	const [data, setData] = useState<PtSlabs | null>(null);
	const [rows, setRows] = useState<PtSlab[]>([]);
	const [effectiveMonth, setEffectiveMonth] = useState(toMonthInput(firstOfCurrentMonth()));
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [showValidation, setShowValidation] = useState(false);
	const { hasAnyPermission } = useAuth();
	const canManage = hasAnyPermission(["PAYROLL_MANAGE"]);

	useEffect(() => {
		getPtSlabs()
			.then((result) => {
				setData(result);
				setRows(result.slabs);
				if (result.effectiveFrom) setEffectiveMonth(toMonthInput(result.effectiveFrom));
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the Professional Tax slabs"));
	}, []);

	function update(index: number, change: Partial<PtSlab>) {
		setSaved(false);
		setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));
	}

	const parse = (value: string): number | null => (value === "" ? null : Number(value));
	const parseRequired = (value: string): number => (value === "" ? Number.NaN : Number(value));
	const show = (value: number) => (Number.isNaN(value) ? "" : value);
	const invalidRows = rows.some((row) => !Number.isFinite(row.minGross) || !Number.isFinite(row.monthlyAmount));

	async function handleSave() {
		if (invalidRows) {
			setShowValidation(true);
			return;
		}
		setShowValidation(false);
		setError(null);
		try {
			const result = await savePtSlabs(fromMonthInput(effectiveMonth), rows);
			setData(result);
			setRows(result.slabs);
			setSaved(true);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the slabs");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Typography variant="h6">Professional Tax slabs{data?.state ? ` - ${data.state}` : ""}</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				{!data?.state ? (
					<Alert severity="info">Choose and save a PT state above to see its slabs.</Alert>
				) : (
					<>
						<Alert severity="warning">
							These slabs are unverified defaults: confirm every amount with your CA. The upper limit is inclusive; a gross between two slabs falls into the
							higher one. A month override (for example February = 2) replaces the monthly amount in that month.
						</Alert>
						{showValidation && invalidRows && <Alert severity="error">Every slab needs a "from gross" and a monthly amount. Fill the empty fields or remove the slab.</Alert>}
					{saved && <Alert severity="success">Slabs saved.</Alert>}
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>From gross</TableCell>
									<TableCell>Up to gross (blank = no limit)</TableCell>
									<TableCell>Monthly amount</TableCell>
									<TableCell>Override month (1-12)</TableCell>
									<TableCell>Override amount</TableCell>
									{canManage && <TableCell />}
								</TableRow>
							</TableHead>
							<TableBody>
								{rows.map((row, index) => (
									<TableRow key={index}>
										{canManage ? (
											<>
												<TableCell>
													<TextField size="small" type="number" value={show(row.minGross)} onChange={(e) => update(index, { minGross: parseRequired(e.target.value) })} />
												</TableCell>
												<TableCell>
													<TextField size="small" type="number" value={row.maxGross ?? ""} onChange={(e) => update(index, { maxGross: parse(e.target.value) })} />
												</TableCell>
												<TableCell>
													<TextField size="small" type="number" value={show(row.monthlyAmount)} onChange={(e) => update(index, { monthlyAmount: parseRequired(e.target.value) })} />
												</TableCell>
												<TableCell>
													<TextField size="small" type="number" value={row.monthOverride ?? ""} onChange={(e) => update(index, { monthOverride: parse(e.target.value) })} />
												</TableCell>
												<TableCell>
													<TextField size="small" type="number" value={row.monthOverrideAmount ?? ""} onChange={(e) => update(index, { monthOverrideAmount: parse(e.target.value) })} />
												</TableCell>
												<TableCell>
													<Button size="small" onClick={() => setRows((current) => current.filter((_r, i) => i !== index))}>
														Remove
													</Button>
												</TableCell>
											</>
										) : (
											<>
												<TableCell>{money(row.minGross)}</TableCell>
												<TableCell>{row.maxGross === null ? "No limit" : money(row.maxGross)}</TableCell>
												<TableCell>{money(row.monthlyAmount)}</TableCell>
												<TableCell>{row.monthOverride ?? ""}</TableCell>
												<TableCell>{row.monthOverrideAmount === null ? "" : money(row.monthOverrideAmount)}</TableCell>
											</>
										)}
									</TableRow>
								))}
							</TableBody>
						</Table>
						<Can anyOf={["PAYROLL_MANAGE"]}>
							<Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
								<TextField
									label="Slabs effective from"
									type="month"
									size="small"
									value={effectiveMonth}
									onChange={(e) => setEffectiveMonth(e.target.value)}
									slotProps={{ inputLabel: { shrink: true } }}
								/>
								<Button onClick={() => setRows((current) => [...current, { minGross: 0, maxGross: null, monthlyAmount: 0, monthOverride: null, monthOverrideAmount: null }])}>
									Add slab
								</Button>
								<Button variant="contained" onClick={handleSave}>
									Save slabs
								</Button>
							</Stack>
						</Can>
					</>
				)}
			</Stack>
		</Paper>
	);
}

function StaffSection() {
	const [rows, setRows] = useState<StaffStatutory[]>([]);
	const [staff, setStaff] = useState<StaffProfileResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [editing, setEditing] = useState<{ staffProfileId: number; label: string } | null>(null);
	const [error, setError] = useState<string | null>(null);
	const { hasAnyPermission } = useAuth();
	const canEdit = hasAnyPermission(["HR_PAYROLL_VIEW"]) && hasAnyPermission(["PAYROLL_MANAGE", "HR_STAFF_MANAGE"]);

	function refresh() {
		listStaffStatutory()
			.then(setRows)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load staff statutory details"));
	}

	useEffect(refresh, []);

	function openAdd() {
		listStaffProfiles().then(setStaff).catch(() => {});
		listPersons().then(setPersons).catch(() => {});
		setEditing({ staffProfileId: 0, label: "" });
	}

	function nameOf(profile: StaffProfileResponse): string {
		const person = persons.find((p) => p.id === profile.personId);
		return `${person ? `${person.firstName} ${person.lastName}` : `Person #${profile.personId}`} (${profile.employeeCode})`;
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
					<Typography variant="h6">Staff statutory details</Typography>
					{canEdit && (
						<Button variant="contained" onClick={openAdd}>
							Add details
						</Button>
					)}
				</Stack>
				<Typography variant="body2" color="text.secondary">
					PAN, UAN and ESI number, PF opt-out and tax regime (stored for the income-tax step). PAN is masked here; the full number is shown only to users who can see payroll details.
				</Typography>
				{error && <Alert severity="error">{error}</Alert>}
				{rows.length === 0 ? (
					<Alert severity="info">No staff statutory details recorded yet.</Alert>
				) : (
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Staff</TableCell>
								<TableCell>PAN</TableCell>
								<TableCell>UAN</TableCell>
								<TableCell>ESI number</TableCell>
								<TableCell>PF opt-out</TableCell>
								<TableCell>Tax regime</TableCell>
								{canEdit && <TableCell />}
							</TableRow>
						</TableHead>
						<TableBody>
							{rows.map((row) => (
								<TableRow key={row.staffProfileId}>
									<TableCell>
										{row.staffName} ({row.employeeCode})
									</TableCell>
									<TableCell>{row.pan ?? ""}</TableCell>
									<TableCell>{row.uan ?? ""}</TableCell>
									<TableCell>{row.esiNumber ?? ""}</TableCell>
									<TableCell>{row.pfOptOut ? "Yes" : "No"}</TableCell>
									<TableCell>{row.taxRegime === "OLD" ? "Old" : "New"}</TableCell>
									{canEdit && (
										<TableCell>
											<Button size="small" onClick={() => setEditing({ staffProfileId: row.staffProfileId, label: row.staffName })}>
												Edit
											</Button>
										</TableCell>
									)}
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Stack>
			{editing && (
				<StaffDetailDialog
					target={editing}
					staff={staff.filter((s) => s.status === "ACTIVE" || s.status === "ON_LEAVE")}
					nameOf={nameOf}
					onCancel={() => setEditing(null)}
					onSaved={() => {
						setEditing(null);
						refresh();
					}}
				/>
			)}
		</Paper>
	);
}

function StaffDetailDialog({
	target,
	staff,
	nameOf,
	onCancel,
	onSaved,
}: {
	target: { staffProfileId: number; label: string };
	staff: StaffProfileResponse[];
	nameOf: (profile: StaffProfileResponse) => string;
	onCancel: () => void;
	onSaved: () => void;
}) {
	const [staffId, setStaffId] = useState(target.staffProfileId ? String(target.staffProfileId) : "");
	const [pan, setPan] = useState("");
	const [uan, setUan] = useState("");
	const [esiNumber, setEsiNumber] = useState("");
	const [pfOptOut, setPfOptOut] = useState(false);
	const [regime, setRegime] = useState<"NEW" | "OLD">("NEW");
	const [declared, setDeclared] = useState("");
	const [loaded, setLoaded] = useState(false);
	// What the server returned, to tell an untouched (or masked) identifier from an edited or cleared one.
	const [original, setOriginal] = useState({ pan: "", uan: "", esiNumber: "" });
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	// Load the full record (whole PAN) for the chosen staff member; blank when they have none yet.
	useEffect(() => {
		setLoaded(false);
		if (!staffId) return;
		getStaffStatutory(Number(staffId))
			.then((detail) => {
				setOriginal({ pan: detail?.pan ?? "", uan: detail?.uan ?? "", esiNumber: detail?.esiNumber ?? "" });
				setPan(detail?.pan ?? "");
				setUan(detail?.uan ?? "");
				setEsiNumber(detail?.esiNumber ?? "");
				setPfOptOut(detail?.pfOptOut ?? false);
				setRegime(detail?.taxRegime ?? "NEW");
				setDeclared(detail?.oldRegimeAnnualDeclared == null ? "" : String(detail.oldRegimeAnnualDeclared));
				setLoaded(true);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the details"));
	}, [staffId]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setError(null);
		setBusy(true);
		try {
			// null = unchanged (untouched field, or a masked PAN); a field the user emptied is cleared explicitly.
			const pending = (value: string, before: string) => (value.trim() === before.trim() ? null : value.trim() || null);
			const cleared = (value: string, before: string) => before.trim() !== "" && value.trim() === "";
			await saveStaffStatutory(Number(staffId), {
				pan: pending(pan, original.pan),
				clearPan: cleared(pan, original.pan),
				uan: pending(uan, original.uan),
				clearUan: cleared(uan, original.uan),
				esiNumber: pending(esiNumber, original.esiNumber),
				clearEsiNumber: cleared(esiNumber, original.esiNumber),
				pfOptOut,
				taxRegime: regime,
				oldRegimeAnnualDeclared: declared === "" ? null : Number(declared),
			});
			onSaved();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the details");
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open onClose={onCancel} fullWidth maxWidth="sm">
			<form onSubmit={handleSubmit}>
				<DialogTitle>Statutory details{target.label ? ` - ${target.label}` : ""}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{error && <Alert severity="error">{error}</Alert>}
						{!target.staffProfileId && (
							<TextField select label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)} required fullWidth>
								{staff.map((s) => (
									<MenuItem key={s.id} value={String(s.id)}>
										{nameOf(s)}
									</MenuItem>
								))}
							</TextField>
						)}
						<TextField label="PAN" value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} slotProps={{ htmlInput: { maxLength: 10 } }} helperText="For example ABCDE1234F" disabled={!loaded} />
						<TextField label="UAN" value={uan} onChange={(e) => setUan(e.target.value)} slotProps={{ htmlInput: { maxLength: 12 } }} helperText="12 digits" disabled={!loaded} />
						<TextField label="ESI number" value={esiNumber} onChange={(e) => setEsiNumber(e.target.value)} slotProps={{ htmlInput: { maxLength: 17 } }} helperText="17 digits" disabled={!loaded} />
						<FormControlLabel control={<Switch checked={pfOptOut} onChange={(e) => setPfOptOut(e.target.checked)} disabled={!loaded} />} label="Opted out of PF" />
						<TextField select label="Tax regime" value={regime} onChange={(e) => setRegime(e.target.value as "NEW" | "OLD")} disabled={!loaded}>
							<MenuItem value="NEW">New regime</MenuItem>
							<MenuItem value="OLD">Old regime</MenuItem>
						</TextField>
						{regime === "OLD" && (
							<TextField label="Declared annual deductions (old regime)" type="number" value={declared} onChange={(e) => setDeclared(e.target.value)} disabled={!loaded} />
						)}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={onCancel}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={busy || !loaded || !staffId}>
						Save
					</Button>
				</DialogActions>
			</form>
		</Dialog>
	);
}
