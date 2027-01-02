import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import FilterListIcon from "@mui/icons-material/FilterList";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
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
import { ApiError } from "../../api/client";
import {
	addBed,
	freeBedsOf,
	listHostelResidents,
	listHostels,
	listRooms,
	setBedStatus,
	setRoomStatus,
	updateRoom,
	type BedResponse,
	type BedStatus,
	type HostelResponse,
	type RoomResponse,
	type StayResponse,
} from "../../api/hostels";
import { useAuth } from "../../auth/AuthContext";
import { MoreMenu } from "../../components/MoreMenu";
import { bedNote } from "./bedNote";
import { ChangeBedDialog } from "./ChangeBedDialog";
import { FloorSelect } from "./FloorSelect";
import { VacateDialog } from "./VacateDialog";

const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** The Save button sits below the students, outside the form it submits. */
const FORM_ID = "room-details";

interface RoomDetails {
	floor: string;
	roomType: string;
}

/** Pick a room (kept in `?room=`), then change its details, its beds and who is in them. */
export function RoomPage() {
	const hostelId = Number(useParams().id);
	const [searchParams, setSearchParams] = useSearchParams();
	const roomId = Number(searchParams.get("room"));
	const hostelPath = `/hostel/${hostelId}`;
	const navigate = useNavigate();
	const { hasPermission, permissionsLoaded } = useAuth();
	const canSetup = hasPermission("HOSTEL_SETUP");
	const canAllocate = hasPermission("HOSTEL_ALLOCATE");

	const [hostel, setHostel] = useState<HostelResponse | null>(null);
	const [rooms, setRooms] = useState<RoomResponse[] | null>(null);
	const [residents, setResidents] = useState<StayResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [moving, setMoving] = useState<{ stayId: number; studentName: string } | null>(null);
	const [draft, setDraft] = useState<RoomDetails | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [saved, setSaved] = useState(false);
	// Open until a room is chosen, as the room is picked there.
	const [filtersOpen, setFiltersOpen] = useState(roomId === 0);
	const [addingBed, setAddingBed] = useState(false);
	const [renaming, setRenaming] = useState(false);
	const [vacating, setVacating] = useState<{ stayId: number; studentName: string } | null>(null);

	const reload = useCallback(() => {
		setError(null);
		const failed = (err: unknown) => setError(messageOf(err, "Could not load the room"));
		listHostels()
			.then((items) => setHostel(items.find((h) => h.id === hostelId) ?? null))
			.catch(failed);
		listRooms(hostelId).then(setRooms).catch(failed);
		listHostelResidents(hostelId).then(setResidents).catch(failed);
	}, [hostelId]);

	useEffect(reload, [reload]);

	const room = rooms?.find((r) => r.id === roomId) ?? null;
	// Kept after saving: once the reloaded room matches it, there is no change left and Save goes away.
	const original: RoomDetails | null = room && { floor: room.floor?.trim() ?? "", roomType: room.roomType ?? "" };
	const details = draft ?? original;
	const changed =
		details !== null && original !== null && (details.floor !== original.floor || details.roomType.trim() !== original.roomType);

	function edit(change: Partial<RoomDetails>) {
		if (!details) return;
		setSaved(false);
		setDraft({ ...details, ...change });
	}

	async function saveDetails(event: FormEvent) {
		event.preventDefault();
		if (!room || !details || !changed) return;
		setSubmitting(true);
		setSaved(false);
		setError(null);
		try {
			await updateRoom(room.id, { roomNumber: room.roomNumber, floor: details.floor || null, roomType: details.roomType.trim() || null });
			setSaved(true);
			reload();
		} catch (err) {
			setError(messageOf(err, "Could not save"));
		} finally {
			setSubmitting(false);
		}
	}

	const freeBeds = useMemo(() => freeBedsOf(rooms ?? []), [rooms]);

	const sortedRooms = useMemo(() => [...(rooms ?? [])].sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })), [rooms]);

	async function run(action: () => Promise<unknown>, failure: string) {
		try {
			await action();
			reload();
		} catch (err) {
			setError(messageOf(err, failure));
		}
	}

	const changeStatus = (bed: BedResponse, status: BedStatus) => run(() => setBedStatus(bed.id, status), "Could not change the bed");

	function bedButtons(bed: BedResponse) {
		if (bed.stayId !== null) {
			if (!canAllocate) return null;
			const stay = { stayId: bed.stayId, studentName: bed.studentName ?? "" };
			return (
				<>
					{hostel?.status === "ACTIVE" && freeBeds.length > 0 && (
						<Button size="small" aria-label={`Change bed of ${stay.studentName}, bed ${bed.label}`} onClick={() => setMoving(stay)}>
							Change bed
						</Button>
					)}
					<Button size="small" color="error" aria-label={`Vacate ${stay.studentName}, bed ${bed.label}`} onClick={() => setVacating(stay)}>
						Vacate
					</Button>
				</>
			);
		}
		return (
			<>
				{canAllocate && bed.status === "ACTIVE" && room?.status === "ACTIVE" && hostel?.status === "ACTIVE" && (
					<Button size="small" aria-label={`Allot bed ${bed.label}`} component={Link} to={`${hostelPath}/allot?bed=${bed.id}`}>
						Allot
					</Button>
				)}
				{canSetup && bed.status !== "ACTIVE" && (
					<Button size="small" aria-label={`Bring bed ${bed.label} back into use`} onClick={() => void changeStatus(bed, "ACTIVE")}>
						Bring back into use
					</Button>
				)}
				{canSetup && bed.status === "ACTIVE" && (
					<Button size="small" aria-label={`Mark bed ${bed.label} under maintenance`} onClick={() => void changeStatus(bed, "MAINTENANCE")}>
						Under maintenance
					</Button>
				)}
				{canSetup && bed.status !== "RETIRED" && (
					<Button size="small" aria-label={`Retire bed ${bed.label}`} onClick={() => void changeStatus(bed, "RETIRED")}>
						Retire
					</Button>
				)}
			</>
		);
	}

	if (permissionsLoaded && !canSetup && !canAllocate) return <Navigate to={hostelPath} replace />;

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
				<IconButton aria-label="Back to hostel" onClick={() => navigate(hostelPath)} sx={{ ml: -1, mr: 0.5 }}>
					<ArrowBackIcon />
				</IconButton>
				<Box>
					<Typography variant="h5" component="h1">
						Edit room
					</Typography>
					{hostel && <Typography color="text.secondary">{hostel.name}</Typography>}
				</Box>
				<Box sx={{ ml: "auto", display: "flex", alignItems: "center", gap: 1 }}>
					{/* Hidden rather than removed, so folding it away keeps what was typed. */}
					<Box sx={{ display: filtersOpen ? "flex" : "none", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 1 }}>
						<TextField
							select
							size="small"
							label="Room"
							value={room ? String(room.id) : ""}
							onChange={(e) => {
								setDraft(null);
								setSaved(false);
								setError(null);
								setSearchParams({ room: e.target.value }, { replace: true });
							}}
							sx={{ width: 150 }}
						>
							{sortedRooms.map((r) => (
								<MenuItem key={r.id} value={String(r.id)}>
									Room {r.roomNumber}
									{r.status === "INACTIVE" ? " - closed" : ""}
								</MenuItem>
							))}
						</TextField>
						{details && canSetup && (
							<Box component="form" id={FORM_ID} onSubmit={saveDetails} sx={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 1 }}>
								<Box sx={{ width: 120 }}>
									<FloorSelect size="small" value={details.floor} onChange={(floor) => edit({ floor })} />
								</Box>
								<TextField size="small" label="Room type" placeholder="Dormitory" value={details.roomType} onChange={(e) => edit({ roomType: e.target.value })} sx={{ width: 150 }} />
							</Box>
						)}
					</Box>
					<IconButton aria-label="Filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
						<FilterListIcon />
					</IconButton>
					{room && canSetup && (
						<MoreMenu
							label="Actions for this room"
							actions={[
								{ label: "Add bed", onClick: () => setAddingBed(true) },
								{ label: "Rename room", onClick: () => setRenaming(true) },
								{
									label: room.status === "ACTIVE" ? "Close room" : "Reopen room",
									onClick: () => void run(() => setRoomStatus(room.id, room.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"), "Could not change the room"),
								},
							]}
						/>
					)}
				</Box>
			</Box>
			{error && <Alert severity="error">{error}</Alert>}
			{saved && !error && <Alert severity="success">Room saved.</Alert>}
			{rooms !== null && !room && <Alert severity="info">Choose a room to see its students.</Alert>}

			{room && (
				<Paper sx={{ p: 2 }}>
					<Typography variant="subtitle1" sx={{ mb: 1 }}>
						Students in room {room.roomNumber}
					</Typography>
					{room.beds.length === 0 ? (
						<Alert severity="info">This room has no beds yet.</Alert>
					) : (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Bed</TableCell>
										<TableCell>Student</TableCell>
										<TableCell>Class</TableCell>
										<TableCell>Since</TableCell>
										<TableCell>Hostel fee</TableCell>
										<TableCell />
									</TableRow>
								</TableHead>
								<TableBody>
									{room.beds.map((bed) => {
										const stay = bed.stayId === null ? undefined : residents.find((r) => r.id === bed.stayId);
										return (
											<TableRow key={bed.id}>
												<TableCell>{bed.label}</TableCell>
												<TableCell>{bedNote(bed)}</TableCell>
												<TableCell>{[stay?.className, stay?.sectionName].filter(Boolean).join(" ") || "-"}</TableCell>
												<TableCell>{stay?.fromDate ?? "-"}</TableCell>
												<TableCell>{stay?.feeName ?? "-"}</TableCell>
												<TableCell align="right">{bedButtons(bed)}</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Paper>
			)}

			{canSetup && changed && (
				<Box sx={{ display: "flex", justifyContent: "flex-end" }}>
					<Button type="submit" form={FORM_ID} variant="contained" disabled={submitting}>
						Save
					</Button>
				</Box>
			)}

			<OneFieldDialog
				open={addingBed && room !== null}
				title={`Add bed to room ${room?.roomNumber ?? ""}`}
				label="Bed name"
				placeholder="5"
				failure="Could not add the bed"
				onSave={(label) => addBed(roomId, label)}
				onClose={() => setAddingBed(false)}
				onDone={() => { setAddingBed(false); reload(); }}
			/>
			<OneFieldDialog
				open={renaming && room !== null}
				title={`Rename room ${room?.roomNumber ?? ""}`}
				label="Room number"
				initial={room?.roomNumber}
				failure="Could not rename the room"
				onSave={(roomNumber) => updateRoom(roomId, { roomNumber, floor: room?.floor ?? null, roomType: room?.roomType ?? null })}
				onClose={() => setRenaming(false)}
				onDone={() => { setRenaming(false); reload(); }}
			/>
			<ChangeBedDialog moving={moving} freeBeds={freeBeds} onClose={() => setMoving(null)} onDone={() => { setMoving(null); reload(); }} />
			<VacateDialog open={vacating !== null} stayId={vacating?.stayId ?? null} studentName={vacating?.studentName ?? ""} onClose={() => setVacating(null)} onDone={() => { setVacating(null); reload(); }} />
		</Stack>
	);
}

interface OneFieldDialogProps {
	open: boolean;
	title: string;
	label: string;
	initial?: string;
	placeholder?: string;
	failure: string;
	onSave: (value: string) => Promise<unknown>;
	onClose: () => void;
	onDone: () => void;
}

function OneFieldDialog({ open, title, label, initial = "", placeholder, failure, onSave, onClose, onDone }: OneFieldDialogProps) {
	const [value, setValue] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open) return;
		setValue(initial);
		setError(null);
	}, [open, initial]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			await onSave(value.trim());
			onDone();
		} catch (err) {
			setError(messageOf(err, failure));
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
			<DialogTitle>{title}</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					<TextField label={label} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} required fullWidth />
					{error && <Alert severity="error">{error}</Alert>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || value.trim() === "" || value.trim() === initial}>
					Save
				</Button>
			</DialogActions>
		</Dialog>
	);
}
