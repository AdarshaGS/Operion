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
import { PanelTitle } from "./PanelTitle";
import AddIcon from "@mui/icons-material/Add";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { ApiError } from "../../api/client";
import {
	closeAcademicYear,
	createAcademicYear,
	listAcademicYears,
	markAcademicYearCurrent,
	type AcademicYearResponse,
	type RolloverReport,
} from "../../api/academicYears";
import { notifyAcademicYearsChanged } from "../../layout/selectedAcademicYear";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { NewYearSetupDialog } from "./NewYearSetupDialog";
import { AcademicTermsDialog } from "./AcademicTermsDialog";
import { RolloverDialog } from "./RolloverDialog";

export function AcademicYearsPanel() {
	const successStamp = useSuccessStamp();
	const [years, setYears] = useState<AcademicYearResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [name, setName] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [setupYear, setSetupYear] = useState<AcademicYearResponse | null>(null);
	const [rolloverTarget, setRolloverTarget] = useState<AcademicYearResponse | null>(null);
	const [termsYear, setTermsYear] = useState<AcademicYearResponse | null>(null);
	const [rolloverResult, setRolloverResult] = useState<RolloverReport | null>(null);
	// Create, mark-current, close, set-up (template apply) and copy-forward all need ORGANISATION_MANAGE on the backend.
	const canManage = useCan("ORGANISATION_MANAGE");

	function refresh() {
		listAcademicYears()
			.then(setYears)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load academic years"));
	}

	useEffect(refresh, []);

	async function handleMarkCurrent(id: number) {
		try {
			await markAcademicYearCurrent(id);
			successStamp.show("Academic year set as current");
			refresh();
			notifyAcademicYearsChanged();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to mark academic year current");
		}
	}

	async function handleClose(id: number) {
		try {
			await closeAcademicYear(id);
			refresh();
			notifyAcademicYearsChanged();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to close academic year");
		}
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			const created = await createAcademicYear({ name, startDate, endDate });
			setName("");
			setStartDate("");
			setEndDate("");
			setDialogOpen(false);
			refresh();
			notifyAcademicYearsChanged();
			setSetupYear(created);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create academic year");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<PanelTitle>Academic years</PanelTitle>
					<Can anyOf={["ORGANISATION_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
							Add academic year
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}
				{rolloverResult && (
					<Alert severity="success" onClose={() => setRolloverResult(null)}>
						Copied {rolloverResult.sourceYear} into {rolloverResult.targetYear}:{" "}
						{rolloverResult.steps
							.map((step) => `${step.label} (${step.items.reduce((sum, item) => sum + item.copied, 0)})`)
							.join(", ")}
						.
					</Alert>
				)}

				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Name</TableCell>
								<TableCell>Start date</TableCell>
								<TableCell>End date</TableCell>
								<TableCell>Current</TableCell>
								<TableCell>Status</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{years.map((year) => (
								<TableRow key={year.id}>
									<TableCell>{year.name}</TableCell>
									<TableCell>{year.startDate}</TableCell>
									<TableCell>{year.endDate}</TableCell>
									<TableCell>{year.current ? <Chip label="Current" color="primary" size="small" /> : "—"}</TableCell>
									<TableCell>
										<Chip label={year.status} size="small" />
									</TableCell>
									<TableCell>
										<Button size="small" onClick={() => setTermsYear(year)}>
											Terms
										</Button>
										{canManage && (
											<>
											{year.status !== "CLOSED" && (
												<Button size="small" onClick={() => setSetupYear(year)}>
													Set up
												</Button>
											)}
											{year.status !== "CLOSED" && years.length > 1 && (
												<Button size="small" onClick={() => setRolloverTarget(year)}>
													Copy forward
												</Button>
											)}
											{year.status !== "CLOSED" && !year.current && (
												<Button size="small" onClick={() => handleMarkCurrent(year.id)}>
													Mark current
												</Button>
											)}
											{year.status !== "CLOSED" && (
												<Button size="small" color="error" onClick={() => handleClose(year.id)}>
													Close
												</Button>
											)}
											</>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>

			<NewYearSetupDialog
				year={setupYear}
				canCopyForward={setupYear !== null && years.some((year) => year.id !== setupYear.id)}
				onClose={() => setSetupYear(null)}
				onCopyForward={(year) => {
					setSetupYear(null);
					setRolloverTarget(year);
				}}
			/>

			<AcademicTermsDialog year={termsYear} canManage={canManage} onClose={() => setTermsYear(null)} />

			<RolloverDialog
				target={rolloverTarget}
				years={years}
				onClose={() => setRolloverTarget(null)}
				onApplied={(report) => {
					setRolloverTarget(null);
					setRolloverResult(report);
				}}
			/>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>Add academic year</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							label="Name"
							placeholder="2026-2027"
							value={name}
							onChange={(e) => setName(e.target.value)}
							required
							autoFocus
							fullWidth
						/>
						<TextField
							label="Start date"
							type="date"
							value={startDate}
							onChange={(e) => setStartDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField
							label="End date"
							type="date"
							value={endDate}
							onChange={(e) => setEndDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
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
