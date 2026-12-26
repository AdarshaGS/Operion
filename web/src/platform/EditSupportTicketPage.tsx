import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { PlatformApiError } from "./api/platformClient";
import { PlatformPageTitle } from "./layout/PlatformPageTitle";
import { getSupportTicket, listSupportTicketModules, updateSupportTicket, type SupportTicketModule } from "./api/supportTickets";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

export function EditSupportTicketPage() {
	const { ticketId } = useParams<{ ticketId: string }>();
	const id = Number(ticketId);
	const navigate = useNavigate();
	const detailPath = `/platform/support/${ticketId}`;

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
		getSupportTicket(id)
			.then((t) => {
				setSubject(t.subject);
				setDescription(t.description ?? "");
				setPriority(t.priority);
				setModule(t.module ?? "GENERAL");
			})
			.catch((err) => setError(err instanceof PlatformApiError ? err.message : "Failed to load support ticket"));
	}, [id]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			await updateSupportTicket(id, { subject, description: description.trim() === "" ? null : description, priority, module });
			navigate(detailPath);
		} catch (err) {
			setError(err instanceof PlatformApiError ? err.message : "Failed to save the ticket");
			setSubmitting(false);
		}
	}

	return (
		<Stack spacing={3}>
			<PlatformPageTitle title="Edit ticket" backTo={detailPath} backLabel="Back to ticket" />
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
							slotProps={{ htmlInput: { maxLength: 255 } }}
						/>
						<TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} multiline minRows={6} fullWidth />
						<Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
							<TextField select label="Module" value={module} onChange={(e) => setModule(e.target.value)} required sx={{ minWidth: 240 }}>
								{moduleOptions.map((m) => (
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
							<Button onClick={() => navigate(detailPath)} disabled={submitting}>
								Cancel
							</Button>
							<Button type="submit" variant="contained" disabled={submitting || subject.trim() === ""}>
								Save changes
							</Button>
						</Stack>
					</Stack>
				</form>
			</Paper>
		</Stack>
	);
}
