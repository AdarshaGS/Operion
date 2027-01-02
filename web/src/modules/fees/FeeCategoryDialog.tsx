import { useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../api/client";
import { createFeeCategory, updateFeeCategory, type FeeCategoryResponse } from "../../api/feeCategories";

/** The backend needs a short unique code (imports match on it); nobody should have to invent one, so it comes from the name. */
function codeFor(name: string): string {
	const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50);
	return code || `FEE_${Date.now()}`;
}

interface FeeCategoryDialogProps {
	/** Null to add a new category. */
	category: FeeCategoryResponse | null;
	onClose: () => void;
	onSaved: () => void;
}

export function FeeCategoryDialog({ category, onClose, onSaved }: FeeCategoryDialogProps) {
	const [form, setForm] = useState({
		name: category?.name ?? "",
		description: category?.description ?? "",
		feeType: category?.categoryType === "TRANSPORT" || category?.categoryType === "HOSTEL" ? category.categoryType : "GENERAL",
		requiredAtAdmission: category?.requiredAtAdmission ?? false,
	});
	const { isModuleEnabled } = useAuth();
	// Hostel is offered only while the module is on (or when this category already is one, so it still reads correctly).
	const offerHostel = isModuleEnabled("HOSTEL") || category?.categoryType === "HOSTEL";
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		const name = form.name.trim();
		if (!name) return;
		const description = form.description.trim() || null;
		const { feeType, requiredAtAdmission } = form;
		const serviceFee = feeType !== "GENERAL";
		setSubmitting(true);
		setError(null);
		try {
			if (category) {
				await updateFeeCategory(category.id, { name, description, requiredAtAdmission });
			} else {
				await createFeeCategory({
					code: codeFor(name),
					name,
					description,
					categoryType: feeType,
					requiredAtAdmission: !serviceFee && requiredAtAdmission,
				});
			}
			onSaved();
			onClose();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save the fee category");
			setSubmitting(false);
		}
	}

	return (
		<Dialog open onClose={submitting ? undefined : onClose} component="form" onSubmit={handleSave} fullWidth maxWidth="xs">
			<DialogTitle>{category ? "Edit fee category" : "Add fee category"}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField
						label="Name"
						placeholder="Tuition Fee"
						value={form.name}
						onChange={(e) => setForm({ ...form, name: e.target.value })}
						slotProps={{ htmlInput: { maxLength: 100 } }}
						required
						autoFocus
						fullWidth
					/>
					<TextField
						label="Description"
						value={form.description}
						onChange={(e) => setForm({ ...form, description: e.target.value })}
						slotProps={{ htmlInput: { maxLength: 500 } }}
						fullWidth
					/>
					{!category && (
						<TextField select label="Fee type" value={form.feeType} onChange={(e) => setForm({ ...form, feeType: e.target.value })} fullWidth>
							<MenuItem value="GENERAL">General</MenuItem>
							<MenuItem value="TRANSPORT">Transport</MenuItem>
							{offerHostel && <MenuItem value="HOSTEL">Hostel</MenuItem>}
						</TextField>
					)}
					{form.feeType === "GENERAL" && (
						<Box>
							<FormControlLabel
								control={
									<Checkbox checked={form.requiredAtAdmission} onChange={(e) => setForm({ ...form, requiredAtAdmission: e.target.checked })} />
								}
								label="Part of the admission fee"
							/>
							<FormHelperText sx={{ mt: -0.5, ml: 4 }}>
								When admission fee tracking is on, new students must pay the first instalment of this fee to clear admission.
							</FormHelperText>
						</Box>
					)}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || !form.name.trim()}>
					{category ? "Save" : "Add"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
