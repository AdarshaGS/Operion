import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { ApiError } from "../../api/client";
import { deleteFeeCategory, listFeeCategories, type FeeCategoryResponse } from "../../api/feeCategories";
import { FeeCategoryDialog } from "./FeeCategoryDialog";

interface FeeCategoriesPanelProps {
	/** Changes when a category is added, edited or deleted, so the list reloads. */
	version: number;
	onChanged: () => void;
}

export function FeeCategoriesPanel({ version, onChanged }: FeeCategoriesPanelProps) {
	const [categories, setCategories] = useState<FeeCategoryResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [menu, setMenu] = useState<{ anchor: HTMLElement; category: FeeCategoryResponse } | null>(null);
	const [editing, setEditing] = useState<FeeCategoryResponse | null>(null);
	const [deleting, setDeleting] = useState<FeeCategoryResponse | null>(null);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		listFeeCategories()
			.then(setCategories)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load fee categories"));
	}, [version]);

	function openEdit(category: FeeCategoryResponse) {
		setMenu(null);
		setEditing(category);
	}

	function openDelete(category: FeeCategoryResponse) {
		setMenu(null);
		setDialogError(null);
		setDeleting(category);
	}

	async function handleDelete(category: FeeCategoryResponse) {
		setSubmitting(true);
		setDialogError(null);
		try {
			await deleteFeeCategory(category.id);
			setDeleting(null);
			onChanged();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to delete the fee category");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Typography variant="h6">Fee categories</Typography>

				{error && <Alert severity="error">{error}</Alert>}

				<TableContainer>
					<Table size="small" aria-label="Fee categories">
						<TableHead>
							<TableRow>
								<TableCell>Name</TableCell>
								<TableCell>Description</TableCell>
								<TableCell />
							</TableRow>
						</TableHead>
						<TableBody>
							{categories.map((category) => (
								<TableRow key={category.id}>
									<TableCell>
										{category.name}
										{category.categoryType === "TRANSPORT" && <Chip label="Transport" size="small" color="info" sx={{ ml: 1 }} />}
										{category.categoryType === "HOSTEL" && <Chip label="Hostel" size="small" color="info" sx={{ ml: 1 }} />}
										{category.requiredAtAdmission && <Chip label="Admission" size="small" sx={{ ml: 1 }} />}
									</TableCell>
									<TableCell>{category.description ?? "—"}</TableCell>
									<TableCell align="right" padding="checkbox">
										<IconButton
											size="small"
											aria-label={`Actions for ${category.name}`}
											aria-haspopup="menu"
											onClick={(e) => setMenu({ anchor: e.currentTarget, category })}
										>
											<MoreVertIcon fontSize="small" />
										</IconButton>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>

			<Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
				<MenuItem onClick={() => menu && openEdit(menu.category)}>Edit</MenuItem>
				<MenuItem onClick={() => menu && openDelete(menu.category)} sx={{ color: "error.main" }}>
					Delete
				</MenuItem>
			</Menu>

			{editing && <FeeCategoryDialog category={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}

			{deleting && (
				<Dialog open onClose={() => setDeleting(null)} fullWidth maxWidth="xs">
					<DialogTitle>Delete {deleting.name}?</DialogTitle>
					<DialogContent>
						<Stack spacing={2}>
							{dialogError && <Alert severity="error">{dialogError}</Alert>}
							<Typography>This can't be undone. A category already used in a class's fees can't be deleted.</Typography>
						</Stack>
					</DialogContent>
					<DialogActions>
						<Button onClick={() => setDeleting(null)}>Cancel</Button>
						<Button
							color="error"
							variant="contained"
							disabled={submitting}
							onClick={() => handleDelete(deleting)}
						>
							Delete
						</Button>
					</DialogActions>
				</Dialog>
			)}
		</Paper>
	);
}
