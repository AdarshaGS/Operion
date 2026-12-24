import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import AddIcon from "@mui/icons-material/Add";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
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
import { PanelTitle } from "./PanelTitle";
import { Can } from "../../auth/Can";
import { useAuth } from "../../auth/AuthContext";
import {
	listSupportTicketModules,
	listSupportTickets,
	type SupportTicketModule,
	type SupportTicketResponse,
} from "../../api/supportTickets";
import { ApiError } from "../../api/client";

/** Core areas that are never switched off, so always offered alongside the organisation's enabled modules. */
const ALWAYS_ON_AREAS = new Set(["GENERAL", "SETTINGS"]);

const STATUS_OPTIONS = [
	{ value: "OPEN", label: "Open" },
	{ value: "IN_PROGRESS", label: "In progress" },
	{ value: "RESOLVED", label: "Resolved" },
	{ value: "CLOSED", label: "Closed" },
];
const NO_MODULE = "__NONE__";

function statusColor(status: string): "default" | "info" | "success" | "warning" {
	if (status === "OPEN") return "warning";
	if (status === "IN_PROGRESS") return "info";
	if (status === "RESOLVED") return "success";
	return "default";
}

/** Institution-side Support: this organisation's own tickets, plus a "Raise a ticket" button that opens the full-page form. Each ticket lands in
 * the platform admin's Support list, which shows every organisation's tickets. */
export function SupportTicketsPanel() {
	const [tickets, setTickets] = useState<SupportTicketResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const navigate = useNavigate();
	const location = useLocation();
	const [success, setSuccess] = useState<string | null>(
		(location.state as { raised?: boolean } | null)?.raised ? "Ticket raised. The Operion team will pick it up." : null,
	);
	const [moduleOptions, setModuleOptions] = useState<SupportTicketModule[]>([]);
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [moduleFilter, setModuleFilter] = useState("ALL");
	const { isModuleEnabled } = useAuth();
	// Only General plus the modules switched on for this organisation - a hidden module is never offered.
	const visibleModules = useMemo(
		() => moduleOptions.filter((m) => ALWAYS_ON_AREAS.has(m.code) || isModuleEnabled(m.code)),
		[moduleOptions, isModuleEnabled],
	);

	function refresh() {
		listSupportTickets()
			.then(setTickets)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tickets"));
	}

	useEffect(refresh, []);

	useEffect(() => {
		listSupportTicketModules()
			.then(setModuleOptions)
			.catch(() => {});
	}, []);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return tickets.filter((t) => {
			if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
			if (moduleFilter === NO_MODULE ? t.module !== null : moduleFilter !== "ALL" && t.module !== moduleFilter) return false;
			if (q === "") return true;
			return [t.subject, t.description ?? "", t.requesterEmail].some((v) => v.toLowerCase().includes(q));
		});
	}, [tickets, search, statusFilter, moduleFilter]);

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={3}>
				<Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "center" }}>
					<PanelTitle>Support</PanelTitle>
					<Can anyOf={["ORGANISATION_MANAGE"]}>
						<Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate("/settings/support/new")}>
							Raise a ticket
						</Button>
					</Can>
				</Stack>

				{error && <Alert severity="error">{error}</Alert>}
				{success && (
					<Alert severity="success" onClose={() => setSuccess(null)}>
						{success}
					</Alert>
				)}

				<Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
					<TextField label="Search" size="small" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Subject, description or requester" sx={{ minWidth: 240, flex: 1 }} />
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
						{visibleModules.map((m) => (
							<MenuItem key={m.code} value={m.code}>
								{m.label}
							</MenuItem>
						))}
						<MenuItem value={NO_MODULE}>No module</MenuItem>
					</TextField>
				</Stack>

				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Subject</TableCell>
								<TableCell>Module</TableCell>
									<TableCell>Priority</TableCell>
								<TableCell>Status</TableCell>
								<TableCell>Assignee</TableCell>
								<TableCell>Raised by</TableCell>
								<TableCell>Created</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{filtered.map((ticket) => (
								<TableRow
										key={ticket.id}
										hover
										onClick={() => navigate(`/settings/support/${ticket.id}`)}
										sx={{ cursor: "pointer" }}
									>
									<TableCell>{ticket.subject}</TableCell>
									<TableCell>{ticket.moduleLabel ?? "—"}</TableCell>
										<TableCell>{ticket.priority}</TableCell>
									<TableCell>
										<Chip label={ticket.status.replace("_", " ")} size="small" color={statusColor(ticket.status)} />
									</TableCell>
									<TableCell>{ticket.assigneeEmail ?? "Unassigned"}</TableCell>
									<TableCell>{ticket.requesterEmail}</TableCell>
									<TableCell>{new Date(ticket.createdAt).toLocaleDateString()}</TableCell>
								</TableRow>
							))}
							{filtered.length === 0 && (
								<TableRow>
									<TableCell colSpan={7}>{tickets.length === 0 ? "No tickets raised yet." : "No tickets match these filters."}</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>
		</Paper>
	);
}
