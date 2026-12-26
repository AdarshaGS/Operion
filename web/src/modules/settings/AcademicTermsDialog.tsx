import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import {
	createAcademicTerm,
	deleteAcademicTerm,
	listAcademicTerms,
	updateAcademicTerm,
	type AcademicTermResponse,
	type AcademicYearResponse,
} from "../../api/academicYears";

interface Props {
	year: AcademicYearResponse | null;
	canManage: boolean;
	onClose: () => void;
}

/** Terms are optional slices of an academic year; a closed year's terms are read-only. */
export function AcademicTermsDialog({ year, canManage, onClose }: Props) {
	const [terms, setTerms] = useState<AcademicTermResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [name, setName] = useState("");
	const [sequenceNo, setSequenceNo] = useState("1");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const editable = canManage && year !== null && year.status !== "CLOSED";

	function reset(list: AcademicTermResponse[]) {
		setEditingId(null);
		setName("");
		setSequenceNo(String(list.length + 1));
		setStartDate("");
		setEndDate("");
	}

	function refresh(yearId: number) {
		listAcademicTerms(yearId)
			.then((list) => {
				setTerms(list);
				reset(list);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load terms"));
	}

	useEffect(() => {
		setError(null);
		setTerms([]);
		if (year) refresh(year.id);
	}, [year]);

	function startEdit(term: AcademicTermResponse) {
		setEditingId(term.id);
		setName(term.name);
		setSequenceNo(String(term.sequenceNo));
		setStartDate(term.startDate);
		setEndDate(term.endDate);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		if (!year) return;
		setSubmitting(true);
		setError(null);
		const request = { name, sequenceNo: Number(sequenceNo), startDate, endDate };
		try {
			if (editingId === null) await createAcademicTerm(year.id, request);
			else await updateAcademicTerm(year.id, editingId, request);
			refresh(year.id);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save term");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleDelete(term: AcademicTermResponse) {
		if (!year) return;
		setError(null);
		try {
			await deleteAcademicTerm(year.id, term.id);
			refresh(year.id);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to delete term");
		}
	}

	return (
		<Dialog open={year !== null} onClose={onClose} fullWidth maxWidth="md">
			<DialogTitle>Terms{year ? ` - ${year.name}` : ""}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					{terms.length === 0 ? (
						<Typography color="text.secondary">No terms. Terms are optional; add them to group exams by term.</Typography>
					) : (
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>#</TableCell>
									<TableCell>Name</TableCell>
									<TableCell>Start date</TableCell>
									<TableCell>End date</TableCell>
									{editable && <TableCell />}
								</TableRow>
							</TableHead>
							<TableBody>
								{terms.map((term) => (
									<TableRow key={term.id}>
										<TableCell>{term.sequenceNo}</TableCell>
										<TableCell>{term.name}</TableCell>
										<TableCell>{term.startDate}</TableCell>
										<TableCell>{term.endDate}</TableCell>
										{editable && (
											<TableCell>
												<Button size="small" onClick={() => startEdit(term)}>
													Edit
												</Button>
												<Button size="small" color="error" onClick={() => handleDelete(term)}>
													Delete
												</Button>
											</TableCell>
										)}
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
					{editable && (
						<Stack component="form" onSubmit={handleSubmit} direction="row" spacing={1} sx={{ alignItems: "center" }}>
							<TextField label="#" type="number" value={sequenceNo} onChange={(e) => setSequenceNo(e.target.value)} required sx={{ width: 80 }} />
							<TextField label="Name" placeholder="Term 1" value={name} onChange={(e) => setName(e.target.value)} required fullWidth />
							<TextField
								label="Start"
								type="date"
								value={startDate}
								onChange={(e) => setStartDate(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true } }}
							/>
							<TextField
								label="End"
								type="date"
								value={endDate}
								onChange={(e) => setEndDate(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true } }}
							/>
							<Button type="submit" variant="contained" disabled={submitting}>
								{editingId === null ? "Add" : "Save"}
							</Button>
							{editingId !== null && <Button onClick={() => reset(terms)}>Cancel</Button>}
						</Stack>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Close</Button>
			</DialogActions>
		</Dialog>
	);
}
