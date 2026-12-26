import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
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
import { createFeeCategory, listFeeCategories, updateFeeCategoryAdmission, type FeeCategoryResponse } from "../../api/feeCategories";

const CATEGORY_TYPES = ["GENERAL", "TRANSPORT"];

export function FeeCategoriesPanel() {
	const [categories, setCategories] = useState<FeeCategoryResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [code, setCode] = useState("");
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [categoryType, setCategoryType] = useState("GENERAL");
	const [requiredAtAdmission, setRequiredAtAdmission] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	function refresh() {
		listFeeCategories()
			.then(setCategories)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load fee categories"));
	}

	useEffect(refresh, []);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await createFeeCategory({ code, name, description: description || null, categoryType, requiredAtAdmission });
			setCode("");
			setName("");
			setDescription("");
			setCategoryType("GENERAL");
			setRequiredAtAdmission(false);
			setDialogOpen(false);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create fee category");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleToggleAdmission(category: FeeCategoryResponse, required: boolean) {
		setError(null);
		try {
			await updateFeeCategoryAdmission(category.id, required);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to update fee category");
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Fee categories</Typography>
					<Button size="small" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
						Add category
					</Button>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Code</TableCell>
								<TableCell>Name</TableCell>
								<TableCell>Description</TableCell>
								<TableCell>Type</TableCell>
								<TableCell>Apply automatically on enrolment</TableCell>
								<TableCell>Status</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{categories.map((category) => (
								<TableRow key={category.id}>
									<TableCell>{category.code}</TableCell>
									<TableCell>{category.name}</TableCell>
									<TableCell>{category.description ?? "—"}</TableCell>
									<TableCell>{category.categoryType}</TableCell>
									<TableCell>
										<Checkbox
											size="small"
											checked={category.requiredAtAdmission}
											onChange={(e) => handleToggleAdmission(category, e.target.checked)}
											slotProps={{ input: { "aria-label": `Apply ${category.name} automatically on enrolment` } }}
										/>
									</TableCell>
									<TableCell>
										<Chip label={category.status} size="small" />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>Add fee category</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField label="Code" placeholder="TUITION" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus fullWidth />
						<TextField label="Name" placeholder="Tuition Fee" value={name} onChange={(e) => setName(e.target.value)} required fullWidth />
						<TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} fullWidth />
						<TextField select label="Type" value={categoryType} onChange={(e) => setCategoryType(e.target.value)} required fullWidth>
							{CATEGORY_TYPES.map((type) => (
								<MenuItem key={type} value={type}>
									{type}
								</MenuItem>
							))}
						</TextField>
						<Box>
							<FormControlLabel
								control={<Checkbox checked={requiredAtAdmission} onChange={(e) => setRequiredAtAdmission(e.target.checked)} />}
								label="Apply automatically on enrolment"
							/>
							<FormHelperText sx={{ mt: -0.5, ml: 4 }}>
								Students are invoiced this fee's first instalment when enrolled, and must pay it to clear admission.
							</FormHelperText>
						</Box>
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
