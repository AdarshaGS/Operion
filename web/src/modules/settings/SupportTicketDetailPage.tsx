import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import {
	addSupportTicketComment,
	getSupportTicket,
	listSupportTicketComments,
	type SupportTicketComment,
	type SupportTicketResponse,
} from "../../api/supportTickets";
import { useCan } from "../../auth/useCan";
import { SupportTicketComments } from "../../components/SupportTicketComments";

const SUPPORT_PATH = "/settings/support";

function statusColor(status: string): "default" | "info" | "success" | "warning" {
	if (status === "OPEN") return "warning";
	if (status === "IN_PROGRESS") return "info";
	if (status === "RESOLVED") return "success";
	return "default";
}

function Detail({ label, value }: { label: string; value: string }) {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="body2">{value}</Typography>
		</Box>
	);
}

/** Institution-side ticket detail: the ticket's details, an Edit action while it is open, and the comment thread. */
export function SupportTicketDetailPage() {
	const { ticketId } = useParams<{ ticketId: string }>();
	const id = Number(ticketId);
	const navigate = useNavigate();
	const canManage = useCan("ORGANISATION_MANAGE");
	const [ticket, setTicket] = useState<SupportTicketResponse | null>(null);
	const [comments, setComments] = useState<SupportTicketComment[]>([]);
	const [error, setError] = useState<string | null>(null);

	function loadComments() {
		return listSupportTicketComments(id)
			.then(setComments)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load comments"));
	}

	useEffect(() => {
		getSupportTicket(id)
			.then(setTicket)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load the ticket"));
		loadComments();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [id]);

	async function handlePost(body: string) {
		await addSupportTicketComment(id, body);
		await loadComments();
	}

	return (
		<Stack spacing={3}>
			<Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
				<Stack direction="row" spacing={0.5} sx={{ alignItems: "center", ml: -1, minWidth: 0 }}>
					<IconButton onClick={() => navigate(SUPPORT_PATH)} aria-label="Back to support">
						<ArrowBackIcon />
					</IconButton>
					<Typography variant="h6" component="h1" noWrap>
						{ticket?.subject ?? "Ticket"}
					</Typography>
					{ticket && <Chip label={ticket.status.replace("_", " ")} size="small" color={statusColor(ticket.status)} sx={{ ml: 1 }} />}
				</Stack>
				{ticket && ticket.status !== "RESOLVED" && ticket.status !== "CLOSED" && canManage && (
					<Button variant="outlined" onClick={() => navigate(`${SUPPORT_PATH}/${ticket.id}/edit`)}>
						Edit
					</Button>
				)}
			</Stack>

			{error && <Alert severity="error">{error}</Alert>}

			{ticket && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Stack direction="row" spacing={4} useFlexGap sx={{ flexWrap: "wrap" }}>
							<Detail label="Module" value={ticket.moduleLabel ?? "—"} />
							<Detail label="Priority" value={ticket.priority} />
							<Detail label="Status" value={ticket.status.replace("_", " ")} />
							<Detail label="Assignee" value={ticket.assigneeEmail ?? "Unassigned"} />
							<Detail label="Raised by" value={ticket.requesterEmail} />
							<Detail label="Created" value={new Date(ticket.createdAt).toLocaleDateString()} />
						</Stack>
						<Typography variant="h6">Description</Typography>
						<Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
							{ticket.description || "No description provided."}
						</Typography>
					</Stack>
				</Paper>
			)}

			{ticket && <SupportTicketComments comments={comments} onPost={handlePost} closed={ticket.status === "CLOSED"} viewer="SCHOOL" />}
		</Stack>
	);
}
