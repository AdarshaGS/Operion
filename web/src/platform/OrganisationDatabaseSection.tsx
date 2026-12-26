import { Fragment, useCallback, useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import StorageIcon from "@mui/icons-material/Storage";
import { SectionCard } from "../components/DashboardKit";
import { PlatformApiError } from "./api/platformClient";
import {
	adoptOrganisationDatabase,
	getOrganisationDatabase,
	registerOrganisationDatabase,
	retryOrganisationDatabaseMigration,
	switchOrganisationDatabaseToShared,
	testOrganisationDatabaseConnection,
	type DatabaseCredentials,
	type OrganisationDatabaseResponse,
	type ProvisionResponse,
} from "./api/organisationDatabase";

type DialogKind = "setup" | "switch" | null;
type SetupMode = "register" | "adopt";

function errorMessage(err: unknown, fallback: string): string {
	return err instanceof PlatformApiError ? err.message : fallback;
}

/** "jdbc:mysql://db-host:3306/school_42?x=y" -> "db-host:3306 / school_42". Falls back to the raw URL. */
function describeUrl(url: string | null): string {
	if (!url) return "-";
	const m = /^jdbc:[^:]+:\/\/([^/?]+)(?:\/([^?;]*))?/.exec(url);
	if (!m) return url;
	return m[2] ? `${m[1]} / ${m[2]}` : m[1];
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<ListItem disableGutters sx={{ alignItems: "flex-start", gap: 2, py: 1.5 }}>
			<Typography variant="subtitle2" sx={{ fontWeight: 700, width: 140, flexShrink: 0 }}>{label}</Typography>
			<Stack spacing={0.25} sx={{ flex: 1, minWidth: 0, alignItems: "flex-end", textAlign: "right" }}>{children}</Stack>
		</ListItem>
	);
}

export function OrganisationDatabaseSection({ orgId }: { orgId: number }) {
	const [db, setDb] = useState<OrganisationDatabaseResponse | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<{ severity: "success" | "error" | "info"; text: string } | null>(null);
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [dialog, setDialog] = useState<DialogKind>(null);
	const [setupMode, setSetupMode] = useState<SetupMode>("register");
	const [confirming, setConfirming] = useState(false);
	const [jdbcUrl, setJdbcUrl] = useState("");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState(false);

	const refresh = useCallback(async () => {
		try {
			setDb(await getOrganisationDatabase(orgId));
			setLoadError(null);
		} catch (err) {
			setLoadError(errorMessage(err, "Failed to load database settings"));
		}
	}, [orgId]);

	useEffect(() => {
		// eslint-disable-next-line react-hooks/set-state-in-effect
		void refresh();
	}, [refresh]);

	const credentials = (): DatabaseCredentials => ({ jdbcUrl: jdbcUrl.trim(), username: username.trim(), password });
	const formComplete = jdbcUrl.trim() !== "" && username.trim() !== "";

	function closeDialog() {
		setDialog(null);
		setConfirming(false);
		setError(null);
		setPassword("");
	}

	async function run(fn: () => Promise<void>, fallback: string) {
		setError(null);
		setNotice(null);
		setBusy(true);
		try {
			await fn();
		} catch (err) {
			setError(errorMessage(err, fallback));
		} finally {
			setPassword("");
			setBusy(false);
		}
	}

	function reportProvision(result: ProvisionResponse, okText: string) {
		if (result.failureType) {
			setError(`Failed: ${result.failureType}`);
		} else {
			setNotice({ severity: "success", text: okText });
			closeDialog();
			setJdbcUrl("");
			setUsername("");
		}
	}

	function reportTest(ok: boolean, failureType: string | null | undefined) {
		setNotice(ok ? { severity: "success", text: "Connection OK" } : { severity: "error", text: `Connection failed: ${failureType ?? "unknown"}` });
	}

	function testForm() {
		return run(async () => {
			const r = await testOrganisationDatabaseConnection(orgId, credentials());
			reportTest(r.ok, r.failureType);
		}, "Failed to test the connection");
	}

	function testStored() {
		return run(async () => {
			const r = await testOrganisationDatabaseConnection(orgId);
			reportTest(r.ok, r.failureType);
		}, "Failed to test the connection");
	}

	function retry() {
		return run(async () => {
			const result = await retryOrganisationDatabaseMigration(orgId);
			if (result.failureType) setNotice({ severity: "error", text: `Failed: ${result.failureType}` });
			else setNotice({ severity: "success", text: "Migration completed" });
			await refresh();
		}, "Failed to retry the migration");
	}

	async function confirmSetup() {
		setConfirming(false);
		if (setupMode === "register") {
			await run(async () => {
				reportProvision(await registerOrganisationDatabase(orgId, credentials()), "Dedicated database registered and activated");
				await refresh();
			}, "Failed to register the database");
		} else {
			await run(async () => {
				reportProvision(await adoptOrganisationDatabase(orgId, credentials()), "Dedicated database adopted and activated");
				await refresh();
			}, "Failed to adopt the database");
		}
	}

	async function confirmSwitch() {
		await run(async () => {
			await switchOrganisationDatabaseToShared(orgId);
			closeDialog();
			setNotice({ severity: "success", text: "Switched back to the shared database" });
			await refresh();
		}, "Failed to switch back to shared");
	}

	function openDialog(kind: DialogKind) {
		setMenuAnchor(null);
		setError(null);
		setNotice(null);
		setConfirming(false);
		setDialog(kind);
	}

	const dedicated = db?.mode === "DEDICATED";
	const active = dedicated && db?.status === "ACTIVE";
	const needsAttention = dedicated && !active;
	const hasMenu = db !== null;
	const actionLabel = setupMode === "register" ? "Register" : "Adopt";

	return (
		<SectionCard
			title="Database"
			icon={<StorageIcon fontSize="small" />}
			tint="blue"
			headerExtra={
				hasMenu && db ? (
					<IconButton size="small" aria-label="Database actions" onClick={(e) => setMenuAnchor(e.currentTarget)}>
						<MoreVertIcon fontSize="small" />
					</IconButton>
				) : undefined
			}
		>
			<Stack spacing={2}>
				{loadError && <Alert severity="error">{loadError}</Alert>}
				{!dialog && error && <Alert severity="error">{error}</Alert>}
				{notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
				{db && (
					<List disablePadding>
						<Row label="Mode">
							<Typography variant="body2" sx={{ fontWeight: 500 }}>{dedicated ? "Dedicated database" : "Shared database"}</Typography>
						</Row>
						{dedicated && (
							<>
								{db.status && (
									<Fragment>
										<Divider component="li" />
										<Row label="Status">
											<Chip size="small" label={db.status === "ACTIVE" ? "Active" : db.status === "PROVISIONING" ? "Provisioning" : "Unavailable"} color={db.status === "ACTIVE" ? "success" : "warning"} />
										</Row>
									</Fragment>
								)}
								<Divider component="li" />
								<Row label="Connection">
									<Typography variant="body2" sx={{ fontWeight: 500 }}>{describeUrl(db.jdbcUrl)}</Typography>
									<Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>{db.jdbcUrl}</Typography>
								</Row>
								<Divider component="li" />
								<Row label="Username">
									<Typography variant="body2" sx={{ fontWeight: 500 }}>{db.username}</Typography>
								</Row>
								<Divider component="li" />
								<Row label="Password">
									<Typography variant="body2" sx={{ fontWeight: 500 }}>{db.hasPassword ? "Stored" : "Not set"}</Typography>
								</Row>
							</>
						)}
					</List>
				)}
				{db && !dedicated && (
					<Typography variant="body2" color="text.secondary">
						This institution's data lives in the shared school database.
					</Typography>
				)}
				{needsAttention && (
					<Typography variant="body2" color="text.secondary">
						The dedicated database is {db?.status === "PROVISIONING" ? "still being provisioned" : "unavailable"}. Retry the migration or switch back to shared.
					</Typography>
				)}
				{active && (
					<Typography variant="body2" color="text.secondary">
						Active dedicated databases can't be switched back to shared
					</Typography>
				)}
			</Stack>

			<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
				{db && !dedicated && <MenuItem onClick={() => openDialog("setup")}>Use a dedicated database…</MenuItem>}
				{dedicated && <MenuItem onClick={() => { setMenuAnchor(null); void testStored(); }}>Test connection</MenuItem>}
				{needsAttention && <MenuItem onClick={() => { setMenuAnchor(null); void retry(); }}>Retry migration</MenuItem>}
				{needsAttention && <MenuItem onClick={() => openDialog("switch")}>Switch back to shared…</MenuItem>}
			</Menu>

			<Dialog open={dialog === "setup"} onClose={busy ? undefined : closeDialog} fullWidth maxWidth="sm">
				<DialogTitle>{confirming ? `${actionLabel} dedicated database` : "Use a dedicated database"}</DialogTitle>
				<DialogContent>
					{confirming ? (
						<DialogContentText>
							{setupMode === "register"
								? "This migrates the empty database and switches this institution to it. Continue?"
								: "This verifies the copied data belongs only to this institution and switches it to the dedicated database. Continue?"}
						</DialogContentText>
					) : (
						<Stack spacing={2} sx={{ pt: 1 }}>
							<TextField label="JDBC URL" placeholder="jdbc:mysql://host:3306/dbname" value={jdbcUrl} onChange={(e) => setJdbcUrl(e.target.value)} fullWidth />
							<TextField label="Username" value={username} onChange={(e) => setUsername(e.target.value)} fullWidth />
							<TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" fullWidth />
							<RadioGroup value={setupMode} onChange={(e) => setSetupMode(e.target.value as SetupMode)}>
								<FormControlLabel value="register" control={<Radio />} label="New school (register)" />
								<Typography variant="caption" color="text.secondary" sx={{ pl: 4 }}>
									The database is empty; tables are created and the school is switched over.
								</Typography>
								<FormControlLabel value="adopt" control={<Radio />} label="School with copied data (adopt)" />
								<Typography variant="caption" color="text.secondary" sx={{ pl: 4 }}>
									Data was already copied in per docs/runbooks/dedicated-database-upgrade.md; it is verified to hold only this school's data, then activated.
								</Typography>
							</RadioGroup>
						</Stack>
					)}
					{error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
					{notice && !error && <Alert severity={notice.severity} sx={{ mt: 2 }}>{notice.text}</Alert>}
				</DialogContent>
				<DialogActions>
					{confirming ? (
						<>
							<Button onClick={() => setConfirming(false)} disabled={busy}>Back</Button>
							<Button variant="contained" onClick={() => void confirmSetup()} disabled={busy}>Confirm</Button>
						</>
					) : (
						<>
							<Button onClick={() => void testForm()} disabled={busy || !formComplete}>Test connection</Button>
							<Button onClick={closeDialog} disabled={busy}>Cancel</Button>
							<Button variant="contained" onClick={() => { setError(null); setConfirming(true); }} disabled={busy || !formComplete}>{actionLabel}</Button>
						</>
					)}
				</DialogActions>
			</Dialog>

			<Dialog open={dialog === "switch"} onClose={busy ? undefined : closeDialog}>
				<DialogTitle>Switch back to shared</DialogTitle>
				<DialogContent>
					<DialogContentText>This institution will use the shared school database again. Continue?</DialogContentText>
					{error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
				</DialogContent>
				<DialogActions>
					<Button onClick={closeDialog} disabled={busy}>Cancel</Button>
					<Button variant="contained" onClick={() => void confirmSwitch()} disabled={busy}>Confirm</Button>
				</DialogActions>
			</Dialog>
		</SectionCard>
	);
}
