import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import {
	getSupportTicket,
	listSupportTicketModules,
	raiseSupportTicket,
	updateSupportTicket,
	type SupportTicketModule,
	type SupportTicketResponse,
} from "../../api/supportTickets";

/** Core areas that are never switched off, so always offered alongside the organisation's enabled modules. */
const ALWAYS_ON_AREAS = new Set(["GENERAL", "SETTINGS"]);

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const SUPPORT_PATH = "/settings/support";

/** Full-page "Raise a ticket" form for the institution-side Support section. */
export function RaiseSupportTicketPage() {
	const navigate = useNavigate();
	const { ticketId } = useParams<{ ticketId: string }>();
	const editing = ticketId !== undefined;
	const detailPath = `${SUPPORT_PATH}/${ticketId}`;
	const backPath = editing ? detailPath : SUPPORT_PATH;
	const [ticket, setTicket] = useState<SupportTicketResponse | null>(null);
	const { isModuleEnabled, hasAnyPermission } = useAuth();
	const [subject, setSubject] = useState("");
	const [description, setDescription] = useState("");
	const [priority, setPriority] = useState("MEDIUM");
	const [module, setModule] = useState("GENERAL");
	const [moduleOptions, setModuleOptions] = useState<SupportTicketModule[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		listSupportTicketModules()
			.then(setModuleOptions)
			.catch(() => {});
	}, []);

	useEffect(() => {
		if (!editing) return;
		getSupportTicket(Number(ticketId))
			.then((t) => {
				setTicket(t);
				setSubject(t.subject);
				setDescription(t.description ?? "");
				setPriority(t.priority);
				setModule(t.module ?? "GENERAL");
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the ticket"));
	}, [editing, ticketId]);

	const modules = useMemo(
		() => moduleOptions.filter((m) => ALWAYS_ON_AREAS.has(m.code) || isModuleEnabled(m.code)),
		[moduleOptions, isModuleEnabled],
	);

	if (!hasAnyPermission(["ORGANISATION_MANAGE"])) {
		return <Navigate to={SUPPORT_PATH} replace />;
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			const payload = { subject, description: description.trim() === "" ? null : description, priority, module };
			if (editing) {
				await updateSupportTicket(Number(ticketId), payload);
				navigate(detailPath);
			} else {
				await raiseSupportTicket(payload);
				navigate(SUPPORT_PATH, { state: { raised: true } });
			}
		} catch (err) {
			setError(err instanceof ApiError ? err.message : editing ? "Failed to save the ticket" : "Failed to raise the ticket");
			setSubmitting(false);
		}
	}

	return (
		<Stack spacing={3}>
			<Stack direction="row" spacing={0.5} sx={{ alignItems: "center", ml: -1 }}>
				<IconButton onClick={() => navigate(backPath)} aria-label={editing ? "Back to ticket" : "Back to support"}>
					<ArrowBackIcon />
				</IconButton>
				<Typography variant="h6" component="h1">
					{editing ? "Edit ticket" : "Raise a ticket"}
				</Typography>
			</Stack>
			{editing && ticket && (ticket.status === "RESOLVED" || ticket.status === "CLOSED") ? (
				<Alert severity="info">This ticket is resolved or closed and can no longer be edited</Alert>
			) : (
			<Paper sx={{ p: 3 }}>
				<form onSubmit={handleSubmit}>
					<Stack spacing={2}>
						{error && <Alert severity="error">{error}</Alert>}
						<TextField
							label="Subject"
							value={subject}
							onChange={(e) => setSubject(e.target.value)}
							required
							fullWidth
							autoFocus
							slotProps={{ htmlInput: { maxLength: 255 } }}
						/>
						<TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} multiline minRows={6} fullWidth />
						<Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
							<TextField select label="Module" value={module} onChange={(e) => setModule(e.target.value)} required sx={{ minWidth: 240 }}>
								{modules.map((m) => (
									<MenuItem key={m.code} value={m.code}>
										{m.label}
									</MenuItem>
								))}
							</TextField>
							<TextField select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} sx={{ minWidth: 200 }}>
								{PRIORITIES.map((p) => (
									<MenuItem key={p} value={p}>
										{p}
									</MenuItem>
								))}
							</TextField>
						</Stack>
						<Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
							<Button onClick={() => navigate(backPath)} disabled={submitting}>
								Cancel
							</Button>
							<Button type="submit" variant="contained" disabled={submitting || subject.trim() === ""}>
								{editing ? "Save changes" : "Raise ticket"}
							</Button>
						</Stack>
					</Stack>
				</form>
			</Paper>
			)}
		</Stack>
	);
}
