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
import FormControl from "@mui/material/FormControl";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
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
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { Can } from "../../auth/Can";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { DialogErrorAlert } from "../../components/DialogErrorAlert";
import { ApiError } from "../../api/client";
import { loadErrorMessage } from "./loadError";
import { createLeaveType, deleteLeaveType, listLeaveTypes, updateLeaveType, type LeaveCreditMethod, type LeaveTypeResponse } from "../../api/leaveTypes";

const thisMonth = () => {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

function daysGiven(type: LeaveTypeResponse): string {
	if (type.creditMethod === "MONTHLY") return `${type.monthlyDays} a month`;
	return type.defaultAnnualDays === null ? "—" : `${type.defaultAnnualDays} a year`;
}

export function LeaveTypesPanel() {
	const [creditMethod, setCreditMethod] = useState<LeaveCreditMethod>("YEARLY");
	const [monthlyDays, setMonthlyDays] = useState("");
	// yyyy-mm, as the month input gives it.
	const [creditFrom, setCreditFrom] = useState(thisMonth);
	const [maxBalance, setMaxBalance] = useState("");
	const [leaveTypes, setLeaveTypes] = useState<LeaveTypeResponse[]>([]);
	const successStamp = useSuccessStamp();
	const [menu, setMenu] = useState<{ anchor: HTMLElement; leaveType: LeaveTypeResponse } | null>(null);
	const [deleting, setDeleting] = useState<LeaveTypeResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	// null = creating a new leave type; otherwise the one being edited (its code stays fixed).
	const [editing, setEditing] = useState<LeaveTypeResponse | null>(null);
	const [code, setCode] = useState("");
	const [name, setName] = useState("");
	const [defaultAnnualDays, setDefaultAnnualDays] = useState("");
	const [isUnpaid, setIsUnpaid] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	// Shown inside the dialog: the page-level alert sits behind the dialog's backdrop.
	const [dialogError, setDialogError] = useState<string | null>(null);

	function refresh() {
		listLeaveTypes()
			.then(setLeaveTypes)
			.catch((err) => setError(loadErrorMessage(err, "Failed to load leave types")));
	}

	useEffect(refresh, []);

	function openCreate() {
		setEditing(null);
		setCode("");
		setName("");
		setDefaultAnnualDays("");
		setIsUnpaid(false);
		setCreditMethod("YEARLY");
		setMonthlyDays("");
		setCreditFrom(thisMonth());
		setMaxBalance("");
		setDialogError(null);
		setDialogOpen(true);
	}

	function openEdit(leaveType: LeaveTypeResponse) {
		setEditing(leaveType);
		setCode(leaveType.code);
		setName(leaveType.name);
		setDefaultAnnualDays(leaveType.defaultAnnualDays === null ? "" : String(leaveType.defaultAnnualDays));
		setIsUnpaid(leaveType.isUnpaid);
		setCreditMethod(leaveType.creditMethod);
		setMonthlyDays(leaveType.monthlyDays === null ? "" : String(leaveType.monthlyDays));
		setCreditFrom(leaveType.creditFrom?.slice(0, 7) ?? thisMonth());
		setMaxBalance(leaveType.maxBalance === null ? "" : String(leaveType.maxBalance));
		setDialogError(null);
		setDialogOpen(true);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setDialogError(null);
		const monthly = creditMethod === "MONTHLY";
		const values = {
			name,
			isUnpaid,
			creditMethod,
			defaultAnnualDays: !monthly && defaultAnnualDays ? Number(defaultAnnualDays) : null,
			monthlyDays: monthly ? Number(monthlyDays) : null,
			creditFrom: monthly ? `${creditFrom}-01` : null,
			maxBalance: monthly && maxBalance ? Number(maxBalance) : null,
		};
		try {
			if (editing) {
				await updateLeaveType(editing.id, values);
			} else {
				await createLeaveType({ code, ...values });
			}
			setCode("");
			setName("");
			setDefaultAnnualDays("");
			setDialogOpen(false);
			refresh();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : editing ? "Failed to update leave type" : "Failed to create leave type");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleDelete() {
		if (!deleting) return;
		setSubmitting(true);
		setError(null);
		try {
			await deleteLeaveType(deleting.id);
			successStamp.show("Leave type deleted");
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to delete leave type");
		} finally {
			setDeleting(null);
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
					<Typography variant="h6">Leave types</Typography>
					<Can anyOf={["HR_LEAVE_TYPE_MANAGE"]}>
						<Button size="small" startIcon={<AddIcon />} onClick={openCreate}>
							Add leave type
						</Button>
					</Can>
				</Box>

				{error && <Alert severity="error">{error}</Alert>}

				<TableContainer>
					<Table size="small">
						<TableHead>
							<TableRow>
								<TableCell>Code</TableCell>
								<TableCell>Name</TableCell>
								<TableCell>Days given</TableCell>
								<TableCell>Pay</TableCell>
								<TableCell>Status</TableCell>
								<Can anyOf={["HR_LEAVE_TYPE_MANAGE"]}>
									<TableCell align="right">Actions</TableCell>
								</Can>
							</TableRow>
						</TableHead>
						<TableBody>
							{leaveTypes.map((leaveType) => (
								<TableRow key={leaveType.id}>
									<TableCell>{leaveType.code}</TableCell>
									<TableCell>{leaveType.name}</TableCell>
									<TableCell>{daysGiven(leaveType)}</TableCell>
									<TableCell>{leaveType.isUnpaid ? <Chip label="Unpaid" size="small" color="warning" /> : "Paid"}</TableCell>
									<TableCell>
										<Chip label={leaveType.status} size="small" />
									</TableCell>
									<Can anyOf={["HR_LEAVE_TYPE_MANAGE"]}>
										<TableCell align="right">
											<IconButton size="small" aria-label={`Actions for ${leaveType.name}`} aria-haspopup="menu" onClick={(e) => setMenu({ anchor: e.currentTarget, leaveType })}>
												<MoreVertIcon fontSize="small" />
											</IconButton>
										</TableCell>
									</Can>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TableContainer>
			</Stack>

			<Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
				<MenuItem
					onClick={() => {
						if (menu) openEdit(menu.leaveType);
						setMenu(null);
					}}
				>
					<ListItemIcon>
						<EditIcon fontSize="small" />
					</ListItemIcon>
					Edit
				</MenuItem>
				<MenuItem
					sx={{ color: "error.main" }}
					onClick={() => {
						setDeleting(menu?.leaveType ?? null);
						setMenu(null);
					}}
				>
					<ListItemIcon>
						<DeleteIcon fontSize="small" color="error" />
					</ListItemIcon>
					Delete
				</MenuItem>
			</Menu>

			<ConfirmDialog
				open={deleting !== null}
				title={`Delete ${deleting?.name ?? "leave type"}?`}
				message="Staff can no longer request it. Leave already taken stays in their records."
				confirmLabel="Delete"
				busy={submitting}
				onConfirm={() => void handleDelete()}
				onClose={() => setDeleting(null)}
			/>

			<Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
				<DialogTitle>{editing ? "Edit leave type" : "Add leave type"}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
						<TextField label="Code" placeholder="CASUAL" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus={!editing} disabled={!!editing} helperText={editing ? "Code cannot be changed" : undefined} fullWidth />
						<TextField label="Name" placeholder="Casual Leave" value={name} onChange={(e) => setName(e.target.value)} required fullWidth />
						<FormControl>
							<FormLabel id="credit-method-label">How days are given</FormLabel>
							<RadioGroup aria-labelledby="credit-method-label" value={creditMethod} onChange={(e) => setCreditMethod(e.target.value as LeaveCreditMethod)}>
								<FormControlLabel value="YEARLY" control={<Radio size="small" />} label="All at once each year" />
								<FormControlLabel value="MONTHLY" control={<Radio size="small" />} label="Every month" />
							</RadioGroup>
						</FormControl>
						{creditMethod === "YEARLY" ? (
							<TextField
								label="Default annual days"
								type="number"
								value={defaultAnnualDays}
								onChange={(e) => setDefaultAnnualDays(e.target.value)}
								fullWidth
							/>
						) : (
							<>
								<TextField
									label="Days per month"
									type="number"
									value={monthlyDays}
									onChange={(e) => setMonthlyDays(e.target.value)}
									required
									fullWidth
									slotProps={{ htmlInput: { min: 0.25, max: 31, step: 0.25 } }}
								/>
								<TextField
									label="Start from"
									type="month"
									value={creditFrom}
									onChange={(e) => setCreditFrom(e.target.value)}
									helperText="Added automatically overnight, for every month from this one. Days staff already have are kept."
									required
									fullWidth
									slotProps={{ inputLabel: { shrink: true } }}
								/>
								<TextField
									label="Maximum balance (optional)"
									type="number"
									value={maxBalance}
									onChange={(e) => setMaxBalance(e.target.value)}
									helperText="No more days are added while someone has this many unused"
									fullWidth
									slotProps={{ htmlInput: { min: 0.25, max: 366, step: 0.25 } }}
								/>
							</>
						)}
						<FormControlLabel
							control={<Checkbox checked={isUnpaid} onChange={(e) => setIsUnpaid(e.target.checked)} />}
							label="Unpaid leave (deducted from salary)"
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						{editing ? "Save" : "Add"}
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
