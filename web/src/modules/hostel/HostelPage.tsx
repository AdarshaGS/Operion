import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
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
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { ApiError } from "../../api/client";
import { listCampuses, type CampusResponse } from "../../api/campuses";
import { createHostel, GENDER_POLICY_LABEL, listHostels, setHostelStatus, updateHostel, type GenderPolicy, type HostelResponse } from "../../api/hostels";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { MoreMenu } from "../../components/MoreMenu";
import { useSelectedCampusId } from "../../layout/selectedCampus";

export function HostelPage() {
	const navigate = useNavigate();
	const selectedCampusId = useSelectedCampusId();
	const canSetup = useCan("HOSTEL_SETUP");
	const [hostels, setHostels] = useState<HostelResponse[]>([]);
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [reload, setReload] = useState(0);

	const [dialogOpen, setDialogOpen] = useState(false);
	const [editing, setEditing] = useState<HostelResponse | null>(null);
	const [campusId, setCampusId] = useState("");
	const [name, setName] = useState("");
	const [policy, setPolicy] = useState<GenderPolicy>("MIXED");
	const [submitting, setSubmitting] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);

	useEffect(() => {
		// A slow answer for the campus just left must not replace the one now chosen.
		let current = true;
		listHostels(selectedCampusId)
			.then((items) => {
				if (!current) return;
				setHostels(items);
				setError(null);
			})
			.catch((err) => current && setError(err instanceof ApiError ? err.message : "Could not load the hostel list"));
		return () => {
			current = false;
		};
	}, [selectedCampusId, reload]);

	useEffect(() => {
		if (canSetup) listCampuses().then(setCampuses).catch(() => {});
	}, [canSetup]);

	function openAdd() {
		setEditing(null);
		setCampusId(selectedCampusId !== null ? String(selectedCampusId) : campuses.length === 1 ? String(campuses[0].id) : "");
		setName("");
		setPolicy("MIXED");
		setDialogError(null);
		setDialogOpen(true);
	}

	function openEdit(hostel: HostelResponse) {
		setEditing(hostel);
		setName(hostel.name);
		setPolicy(hostel.genderPolicy);
		setDialogError(null);
		setDialogOpen(true);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setDialogError(null);
		try {
			if (editing) await updateHostel(editing.id, { name: name.trim(), genderPolicy: policy });
			else await createHostel({ campusId: Number(campusId), name: name.trim(), genderPolicy: policy });
			setDialogOpen(false);
			setReload((n) => n + 1);
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Could not save the hostel");
		} finally {
			setSubmitting(false);
		}
	}

	async function toggleStatus(hostel: HostelResponse) {
		try {
			await setHostelStatus(hostel.id, hostel.status === "ACTIVE" ? "INACTIVE" : "ACTIVE");
			setReload((n) => n + 1);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not change the hostel");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Hostel</Typography>
					<Can anyOf={["HOSTEL_SETUP"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={openAdd}>
							Add hostel
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}
				{!error && hostels.length === 0 && <Alert severity="info">{selectedCampusId === null ? "No hostel yet." : "No hostel at this campus yet."}</Alert>}

				{hostels.length > 0 && (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Name</TableCell>
									{selectedCampusId === null && <TableCell>Campus</TableCell>}
									<TableCell>For</TableCell>
									<TableCell align="right">Beds</TableCell>
									<TableCell align="right">Occupied</TableCell>
									<TableCell align="right">Free</TableCell>
									{canSetup && <TableCell />}
								</TableRow>
							</TableHead>
							<TableBody>
								{hostels.map((hostel) => (
									<TableRow key={hostel.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/hostel/${hostel.id}`)}>
										<TableCell>
											{hostel.name} {hostel.status === "INACTIVE" && <Chip label="Inactive" size="small" />}
										</TableCell>
										{selectedCampusId === null && <TableCell>{hostel.campusName}</TableCell>}
										<TableCell>{GENDER_POLICY_LABEL[hostel.genderPolicy]}</TableCell>
										<TableCell align="right">{hostel.bedCount}</TableCell>
										<TableCell align="right">{hostel.occupiedBeds}</TableCell>
										<TableCell align="right">{hostel.bedCount - hostel.occupiedBeds}</TableCell>
										{canSetup && (
											<TableCell align="right" onClick={(e) => e.stopPropagation()}>
												<MoreMenu
													label={`Actions for ${hostel.name}`}
													actions={[
														{ label: "Edit", onClick: () => openEdit(hostel) },
														{ label: hostel.status === "ACTIVE" ? "Close hostel" : "Reopen hostel", onClick: () => void toggleStatus(hostel) },
													]}
												/>
											</TableCell>
										)}
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>{editing ? "Edit hostel" : "Add hostel"}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{!editing && (
							<TextField select label="Campus" value={campusId} onChange={(e) => setCampusId(e.target.value)} required fullWidth>
								{campuses.map((campus) => (
									<MenuItem key={campus.id} value={String(campus.id)}>
										{campus.name}
									</MenuItem>
								))}
							</TextField>
						)}
						<TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required fullWidth />
						<TextField select label="Who stays here" value={policy} onChange={(e) => setPolicy(e.target.value as GenderPolicy)} fullWidth>
							{(Object.keys(GENDER_POLICY_LABEL) as GenderPolicy[]).map((key) => (
								<MenuItem key={key} value={key}>
									{GENDER_POLICY_LABEL[key]}
								</MenuItem>
							))}
						</TextField>
						{dialogError && <Alert severity="error">{dialogError}</Alert>}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || name.trim() === "" || (!editing && campusId === "")}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
