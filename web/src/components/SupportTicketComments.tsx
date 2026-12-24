import { useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

export interface SupportTicketCommentView {
	id: number;
	authorType: "SCHOOL" | "PLATFORM";
	authorEmail: string | null;
	body: string;
	createdAt: string;
}

interface Props {
	comments: SupportTicketCommentView[];
	onPost: (body: string) => Promise<void>;
	closed: boolean;
	viewer: "SCHOOL" | "PLATFORM";
}

function authorLabel(comment: SupportTicketCommentView, viewer: "SCHOOL" | "PLATFORM"): string {
	if (comment.authorType === viewer) return "You";
	if (viewer === "SCHOOL") return "Operion support";
	return comment.authorEmail ?? "School";
}

/** Comment thread for a support ticket, shared by the institution and platform sides. Fetching is the page's job. */
export function SupportTicketComments({ comments, onPost, closed, viewer }: Props) {
	const [body, setBody] = useState("");
	const [posting, setPosting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const sorted = [...comments].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setPosting(true);
		setError(null);
		try {
			await onPost(body.trim());
			setBody("");
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to post the comment");
		} finally {
			setPosting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Typography variant="h6">Comments</Typography>
				{sorted.length === 0 && (
					<Typography variant="body2" color="text.secondary">
						No comments yet.
					</Typography>
				)}
				{sorted.map((comment) => (
					<Box
						key={comment.id}
						sx={{
							p: 1.5,
							borderRadius: 1,
							border: 1,
							borderColor: "divider",
							borderLeftWidth: 4,
							borderLeftColor: comment.authorType === "PLATFORM" ? "primary.main" : "grey.500",
						}}
					>
						<Stack direction="row" spacing={1} sx={{ alignItems: "baseline", justifyContent: "space-between" }}>
							<Typography variant="subtitle2">{authorLabel(comment, viewer)}</Typography>
							<Typography variant="caption" color="text.secondary">
								{new Date(comment.createdAt).toLocaleString()}
							</Typography>
						</Stack>
						<Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mt: 0.5 }}>
							{comment.body}
						</Typography>
					</Box>
				))}
				{closed ? (
					<Typography variant="body2" color="text.secondary">
						This ticket is closed — comments are turned off.
					</Typography>
				) : (
					<form onSubmit={handleSubmit}>
						<Stack spacing={1}>
							{error && <Alert severity="error">{error}</Alert>}
							<TextField
								label="Add a comment"
								value={body}
								onChange={(e) => setBody(e.target.value)}
								multiline
								minRows={3}
								fullWidth
								slotProps={{ htmlInput: { maxLength: 5000 } }}
							/>
							<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
								<Button type="submit" variant="contained" disabled={posting || body.trim() === ""}>
									Post comment
								</Button>
							</Box>
						</Stack>
					</form>
				)}
			</Stack>
		</Paper>
	);
}
