import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import AddIcon from "@mui/icons-material/Add";
import { listOrganisationModules } from "./api/organisationModules";
import { listOrganisations, type OrganisationResponse } from "./api/organisations";
import { PlatformApiError } from "./api/platformClient";
import {
	createSupportTicket,
	listSupportTicketModules,
	listSupportTickets,
	type SupportTicketModule,
	type SupportTicketResponse,
} from "./api/supportTickets";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";

const STATUS_COLOR: Record<string, "warning" | "info" | "success" | "default"> = {
	OPEN: "warning",
	IN_PROGRESS: "info",
	RESOLVED: "success",
	CLOSED: "default",
};

const PRIORITY_COLOR: Record<string, "default" | "info" | "warning" | "error"> = {
	LOW: "default",
	MEDIUM: "info",
	HIGH: "warning",
	URGENT: "error",
};

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

const STATUS_OPTIONS = [
	{ value: "OPEN", label: "Open" },
	{ value: "IN_PROGRESS", label: "In progress" },
	{ value: "RESOLVED", label: "Resolved" },
	{ value: "CLOSED", label: "Closed" },
];
/** Core areas that are never switched off, so offered for every school. */
const ALWAYS_ON_AREAS = new Set(["GENERAL", "SETTINGS"]);
const NO_MODULE = "__NONE__";

const EMPTY_FORM = { organisationId: "", subject: "", description: "", priority: "MEDIUM", requesterEmail: "", module: "GENERAL" };

/** MVP list/create for the Support/Issues tracker (#277) - a single description field
 * stands in for a message thread, see SupportTicket's javadoc for the full-thread
 * follow-up this is deliberately not building yet. */
export function SupportTicketsPage() {
	const navigate = useNavigate();
	const [tickets, setTickets] = useState<SupportTicketResponse[] | null>(null);
	const [organisations, setOrganisations] = useState<OrganisationResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	const [moduleOptions, setModuleOptions] = useState<SupportTicketModule[]>([]);
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [moduleFilter, setModuleFilter] = useState("ALL");
	const [orgFilter, setOrgFilter] = useState("ALL");
	/** Module codes switched on for the school picked in the Organisation filter; null = no school picked. */
	const [orgEnabledModules, setOrgEnabledModules] = useState<Set<string> | null>(null);

	const [dialogOpen, setDialogOpen] = useState(false);
	const [form, setForm] = useState(EMPTY_FORM);
	const [submitting, setSubmitting] = useState(false);

	function refresh() {
		listSupportTickets()
			.then(setTickets)
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load support tickets"));
	}

	useEffect(() => {
		refresh();
		listOrganisations().then(setOrganisations).catch(() => {});
		listSupportTicketModules().then(setModuleOptions).catch(() => {});
	}, []);

	useEffect(() => {
		if (orgFilter === "ALL") {
			setOrgEnabledModules(null);
			return;
		}
		let cancelled = false;
		listOrganisationModules(Number(orgFilter))
			.then((states) => {
				if (cancelled) return;
				const enabled = new Set(states.filter((m) => m.enabled).map((m) => m.code));
				setOrgEnabledModules(enabled);
				// A module filter left over from another school that this one doesn't use is cleared.
				setModuleFilter((current) =>
					current === "ALL" || current === NO_MODULE || ALWAYS_ON_AREAS.has(current) || enabled.has(current) ? current : "ALL",
				);
			})
			.catch(() => !cancelled && setOrgEnabledModules(null));
		return () => {
			cancelled = true;
		};
	}, [orgFilter]);

	// With a school picked, offer only the always-on areas plus that school's enabled modules.
	const filterModuleOptions = useMemo(
		() => (orgEnabledModules ? moduleOptions.filter((m) => ALWAYS_ON_AREAS.has(m.code) || orgEnabledModules.has(m.code)) : moduleOptions),
		[moduleOptions, orgEnabledModules],
	);

	const orgName = (id: number) => organisations.find((org) => org.id === id)?.name ?? `#${id}`;

	const ticketOrgIds = useMemo(() => Array.from(new Set((tickets ?? []).map((t) => t.organisationId))), [tickets]);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return (tickets ?? []).filter((t) => {
			if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
			if (orgFilter !== "ALL" && String(t.organisationId) !== orgFilter) return false;
			if (moduleFilter === NO_MODULE ? t.module !== null : moduleFilter !== "ALL" && t.module !== moduleFilter) return false;
			if (q === "") return true;
			const name = (organisations.find((org) => org.id === t.organisationId)?.name ?? `#${t.organisationId}`).toLowerCase();
			return [t.subject, t.description ?? "", t.requesterEmail].some((v) => v.toLowerCase().includes(q)) || name.includes(q);
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tickets, organisations, search, statusFilter, moduleFilter, orgFilter]);

	function field(key: keyof typeof form) {
		return (e: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await createSupportTicket({
				organisationId: Number(form.organisationId),
				subject: form.subject,
				description: form.description || null,
				priority: form.priority,
				requesterEmail: form.requesterEmail,
			});
			setDialogOpen(false);
			setForm(EMPTY_FORM);
			refresh();
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to create support ticket");
		} finally {
			setSubmitting(false);
		}
	}

	const canSubmit = form.organisationId && form.subject && form.requesterEmail;

	return (
		<Stack spacing={2}>
			<PlatformPageTitle
				title="Support / issues"
				actions={
					<Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)} disabled={organisations.length === 0}>
						New ticket
					</Button>
				}
			/>

			{error && <Alert severity="error">{error}</Alert>}

			{tickets && tickets.length === 0 && <Alert severity="info">No support tickets yet.</Alert>}

			{tickets && tickets.length > 0 && (
				<Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
				<TextField label="Search" size="small" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Subject, description, requester or organisation" sx={{ minWidth: 260, flex: 1 }} />
				<TextField select label="Status" size="small" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} sx={{ minWidth: 160 }}>
				<MenuItem value="ALL">All</MenuItem>
				{STATUS_OPTIONS.map((s) => (
				<MenuItem key={s.value} value={s.value}>
				{s.label}
				</MenuItem>
				))}
				</TextField>
				<TextField select label="Module" size="small" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} sx={{ minWidth: 180 }}>
				<MenuItem value="ALL">All</MenuItem>
				{filterModuleOptions.map((m) => (
				<MenuItem key={m.code} value={m.code}>
				{m.label}
				</MenuItem>
				))}
				<MenuItem value={NO_MODULE}>No module</MenuItem>
				</TextField>
				<TextField select label="Organisation" size="small" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)} sx={{ minWidth: 200 }}>
				<MenuItem value="ALL">All</MenuItem>
				{ticketOrgIds.map((orgId) => (
				<MenuItem key={orgId} value={String(orgId)}>
				{orgName(orgId)}
				</MenuItem>
				))}
				</TextField>
				</Stack>
			)}

			{tickets && tickets.length > 0 && (
				<TableContainer component={Paper}>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Subject</TableCell>
								<TableCell>Organisation</TableCell>
								<TableCell>Module</TableCell>
								<TableCell>Priority</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>Assignee</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{filtered.map((ticket) => (
								<TableRow key={ticket.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/platform/support/${ticket.id}`)}>
									<TableCell>{ticket.subject}</TableCell>
									<TableCell>{orgName(ticket.organisationId)}</TableCell>
										<TableCell>{ticket.moduleLabel ?? "—"}</TableCell>
									<TableCell>
										<Chip label={ticket.priority} size="small" color={PRIORITY_COLOR[ticket.priority] ?? "default"} />
									</TableCell>
									<TableCell>
										<Chip label={ticket.status} size="small" color={STATUS_COLOR[ticket.status] ?? "default"} />
									</TableCell>
									<TableCell>{ticket.assigneeEmail ?? "Unassigned"}</TableCell>
								</TableRow>
							))}
							{filtered.length === 0 && (
								<TableRow>
									<TableCell colSpan={6}>No tickets match these filters.</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</TableContainer>
			)}

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="sm">
				<DialogTitle>New support ticket</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Organisation" value={form.organisationId} onChange={field("organisationId")} required fullWidth>
							{organisations.map((org) => (
								<MenuItem key={org.id} value={org.id}>
									{org.name}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Subject" value={form.subject} onChange={field("subject")} required fullWidth />
						<TextField
							label="Description"
							value={form.description}
							onChange={field("description")}
							multiline
							minRows={3}
							fullWidth
						/>
						<TextField select label="Module" value={form.module} onChange={field("module")} fullWidth>
						{moduleOptions.map((m) => (
						<MenuItem key={m.code} value={m.code}>
						{m.label}
						</MenuItem>
						))}
						</TextField>
						<TextField select label="Priority" value={form.priority} onChange={field("priority")} required fullWidth>
							{PRIORITIES.map((priority) => (
								<MenuItem key={priority} value={priority}>
									{priority}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Requester email"
							type="email"
							value={form.requesterEmail}
							onChange={field("requesterEmail")}
							required
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !canSubmit}>
						Create
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
