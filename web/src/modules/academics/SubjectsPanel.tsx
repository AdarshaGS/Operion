import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { Can } from "../../auth/Can";
import { ApiError } from "../../api/client";
import { changeSubjectStatus, createSubject, listSubjects, type SubjectResponse } from "../../api/subjects";

export function SubjectsPanel() {
	const [subjects, setSubjects] = useState<SubjectResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [loaded, setLoaded] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [name, setName] = useState("");
	const [code, setCode] = useState("");
	const [submitting, setSubmitting] = useState(false);

	function refresh() {
		listSubjects()
			.then((list) => {
				setSubjects(list);
				setLoaded(true);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load subjects"));
	}

	useEffect(refresh, []);

	async function handleToggleStatus(subject: SubjectResponse) {
		try {
			await changeSubjectStatus(subject.id, subject.status === "ACTIVE" ? "INACTIVE" : "ACTIVE");
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to update subject status");
		}
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await createSubject({ name, code });
			setName("");
			setCode("");
			setDialogOpen(false);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create subject");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Subjects</Typography>
					<Can anyOf={["SUBJECT_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
							Add subject
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				{loaded && (
				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Name</TableCell>
								<TableCell>Code</TableCell>
								<TableCell>Status</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{subjects.map((subject) => (
								<TableRow key={subject.id}>
									<TableCell>{subject.name}</TableCell>
									<TableCell>{subject.code}</TableCell>
									<TableCell>
										<Chip label={subject.status} size="small" />
									</TableCell>
									<TableCell>
										<Can anyOf={["SUBJECT_MANAGE"]}>
											<Button size="small" onClick={() => handleToggleStatus(subject)}>
												{subject.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
											</Button>
										</Can>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
				)}
			</Stack>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>Add subject</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField label="Name" placeholder="Mathematics" value={name} onChange={(e) => setName(e.target.value)} required autoFocus fullWidth />
						<TextField label="Code" placeholder="MATH" value={code} onChange={(e) => setCode(e.target.value)} required fullWidth />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Add
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
