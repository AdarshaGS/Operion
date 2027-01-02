import { useCallback, useEffect, useMemo, useState, type FormEvent, type SyntheticEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import {
	addWarden,
	createRooms,
	endWarden,
	freeBedsOf,
	GENDER_POLICY_LABEL,
	listHostelResidents,
	listHostels,
	listRooms,
	listWardenOptions,
	listWardens,
	type HostelResponse,
	type RoomResponse,
	type StayResponse,
	type WardenResponse,
	type WardenRole,
} from "../../api/hostels";
import { useCan } from "../../auth/useCan";
import { CompactFilterBar } from "../../components/CompactFilterBar";
import { MoreMenu } from "../../components/MoreMenu";
import { todayIso } from "../../layout/selectedDate";
import { bedNote } from "./bedNote";
import { FloorSelect, GROUND } from "./FloorSelect";

type Tab_ = "occupancy" | "residents" | "wardens";

const ROLE_LABEL: Record<WardenRole, string> = { WARDEN: "Warden", ASSISTANT: "Assistant warden" };

export function HostelDetailPage() {
	const hostelId = Number(useParams().id);
	const navigate = useNavigate();
	const canSetup = useCan("HOSTEL_SETUP");
	const canAllocate = useCan("HOSTEL_ALLOCATE");
	const [tab, setTab] = useState<Tab_>("occupancy");
	const [hostel, setHostel] = useState<HostelResponse | null>(null);
	const [rooms, setRooms] = useState<RoomResponse[]>([]);
	const [search, setSearch] = useState("");
	const [residents, setResidents] = useState<StayResponse[]>([]);
	const [error, setError] = useState<string | null>(null);

	const [addingRooms, setAddingRooms] = useState(false);
	const [addingWarden, setAddingWarden] = useState(false);

	const reload = useCallback(() => {
		setError(null);
		listHostels()
			.then((items) => setHostel(items.find((h) => h.id === hostelId) ?? null))
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the hostel"));
		listRooms(hostelId)
			.then((items) => {
				setRooms(items);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the rooms"));
		listHostelResidents(hostelId)
			.then(setResidents)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the residents"));
	}, [hostelId]);

	useEffect(reload, [reload]);

	const freeBeds = useMemo(() => freeBedsOf(rooms), [rooms]);

	const byFloor = useMemo(() => {
		const groups = new Map<string, RoomResponse[]>();
		for (const room of rooms) {
			const key = room.floor?.trim() || "";
			groups.set(key, [...(groups.get(key) ?? []), room]);
		}
		return [...groups.entries()].sort(([a], [b]) => (a === "" || b === GROUND ? 1 : b === "" || a === GROUND ? -1 : a.localeCompare(b, undefined, { numeric: true })));
	}, [rooms]);

	const hostelActions: { label: string; onClick: () => void }[] = [];
	if (canSetup) hostelActions.push({ label: "Add room", onClick: () => setAddingRooms(true) });
	if ((canSetup || canAllocate) && rooms.length > 0) hostelActions.push({ label: "Edit room", onClick: () => navigate(`/hostel/${hostelId}/rooms`) });
	if (canAllocate && hostel?.status === "ACTIVE" && freeBeds.length > 0) hostelActions.push({ label: "Allot students", onClick: () => navigate(`/hostel/${hostelId}/allot`) });
	if (canSetup && hostel) hostelActions.push({ label: "Add warden", onClick: () => { setTab("wardens"); setAddingWarden(true); } });

	return (
		<Stack spacing={2}>
			<Box>
				<Typography variant="h5">{hostel?.name ?? "Hostel"}</Typography>
				{hostel && (
					<Typography color="text.secondary">
						{hostel.campusName} - {GENDER_POLICY_LABEL[hostel.genderPolicy]} - {hostel.occupiedBeds} of {hostel.bedCount} beds occupied{hostel.status === "INACTIVE" ? " - closed" : ""}
					</Typography>
				)}
			</Box>
			<Box sx={{ borderBottom: 1, borderColor: "divider", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
				<Tabs value={tab} onChange={(_e: SyntheticEvent, value: Tab_) => setTab(value)}>
					<Tab label="Occupancy" value="occupancy" />
					<Tab label="Residents" value="residents" />
					<Tab label="Wardens" value="wardens" />
				</Tabs>
				<Box sx={{ display: "flex", alignItems: "center" }}>
					{tab === "residents" && residents.length > 0 && (
						<CompactFilterBar iconOnly searchValue={search} onSearchChange={setSearch} searchLabel="Search residents" activeFilters={[]} />
					)}
					{hostelActions.length > 0 && <MoreMenu label="Actions for this hostel" actions={hostelActions} />}
				</Box>
			</Box>
			{error && <Alert severity="error">{error}</Alert>}

			{tab === "occupancy" && (
				<Stack spacing={2}>
					{rooms.length === 0 && <Alert severity="info">No rooms yet.</Alert>}
					{byFloor.map(([floor, floorRooms]) => (
						<Box key={floor || "none"}>
							<Typography variant="subtitle1" sx={{ mb: 1 }}>
								{floor ? `Floor: ${floor}` : "Floor not set"}
							</Typography>
							<Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 2 }}>
								{floorRooms.map((room) => (
									<Paper key={room.id} variant="outlined" sx={{ p: 2 }}>
										<Typography variant="subtitle2" sx={{ mb: 1 }}>
											Room {room.roomNumber}
											{room.roomType ? ` (${room.roomType})` : ""}
											{room.status === "INACTIVE" ? " - closed" : ""}
										</Typography>
										{room.beds.map((bed) => {
											const free = bed.status === "ACTIVE" && bed.stayId === null && room.status === "ACTIVE" && hostel?.status === "ACTIVE";
											return (
												<Box key={bed.id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 36 }}>
													<Typography variant="body2" color={free ? "success.main" : "text.primary"}>
														Bed {bed.label}: {bedNote(bed)}
													</Typography>
													{free && canAllocate && (
														<Button size="small" aria-label={`Allot bed ${bed.label} in room ${room.roomNumber}`} component={Link} to={`/hostel/${hostelId}/allot?bed=${bed.id}`}>
															Allot
														</Button>
													)}
												</Box>
											);
										})}
									</Paper>
								))}
							</Box>
						</Box>
					))}
				</Stack>
			)}

			{tab === "residents" && <ResidentsTable residents={residents} search={search} />}
			{tab === "wardens" && hostel && <WardensTab hostel={hostel} canSetup={canSetup} adding={addingWarden} onAddingEnd={() => setAddingWarden(false)} />}

			<AddRoomsDialog open={addingRooms} hostelId={hostelId} onClose={() => setAddingRooms(false)} onDone={() => { setAddingRooms(false); setTab("occupancy"); reload(); }} />
		</Stack>
	);
}

function ResidentsTable({ residents, search }: { residents: StayResponse[]; search: string }) {
	const term = search.trim().toLowerCase();
	const shown = term
		? residents.filter((r) => [r.studentName, r.roomNumber, r.bedLabel, r.className ?? "", r.sectionName ?? ""].some((v) => v.toLowerCase().includes(term)))
		: residents;
	return (
		<Paper sx={{ p: 2 }}>
			<Stack spacing={2}>
				{shown.length === 0 ? (
					<Alert severity="info">{residents.length === 0 ? "No one is staying here yet." : "No residents match your search."}</Alert>
				) : (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Student</TableCell>
									<TableCell>Class</TableCell>
									<TableCell>Room</TableCell>
									<TableCell>Bed</TableCell>
									<TableCell>Since</TableCell>
									<TableCell>Hostel fee</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{shown.map((r) => (
									<TableRow key={r.id}>
										<TableCell>{r.studentName}</TableCell>
										<TableCell>{[r.className, r.sectionName].filter(Boolean).join(" ") || "-"}</TableCell>
										<TableCell>{r.roomNumber}</TableCell>
										<TableCell>{r.bedLabel}</TableCell>
										<TableCell>{r.fromDate}</TableCell>
										<TableCell>{r.feeName ?? "-"}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
		</Paper>
	);
}

/** "101 to 110", counting up the digits at the end the way the server does; null when there are none to count. */
function roomRange(first: string, count: number): string | null {
	const match = /^(.*?)(\d{1,9})$/.exec(first);
	return match && `${first} to ${match[1]}${String(Number(match[2]) + count - 1).padStart(match[2].length, "0")}`;
}

function AddRoomsDialog({ open, hostelId, onClose, onDone }: { open: boolean; hostelId: number; onClose: () => void; onDone: () => void }) {
	const [floor, setFloor] = useState(GROUND);
	const [roomNumber, setRoomNumber] = useState("");
	const [roomType, setRoomType] = useState("");
	const [roomCount, setRoomCount] = useState("1");
	const [bedCount, setBedCount] = useState("1");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open) return;
		setFloor(GROUND);
		setRoomNumber("");
		setRoomType("");
		setRoomCount("1");
		setBedCount("1");
		setError(null);
	}, [open]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			await createRooms(hostelId, { floor, roomType: roomType.trim() || null, firstRoomNumber: roomNumber.trim(), roomCount: rooms, bedsPerRoom: beds });
			onDone();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not save");
		} finally {
			setSubmitting(false);
		}
	}

	const rooms = Number(roomCount);
	const beds = Number(bedCount);
	const several = rooms > 1;
	const range = several ? roomRange(roomNumber.trim(), rooms) : null;
	const countsOk = Number.isInteger(rooms) && rooms >= 1 && rooms <= 100 && Number.isInteger(beds) && beds >= 1 && beds <= 100 && rooms * beds <= 1000;
	return (
		<Dialog open={open} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
			<DialogTitle>Add room</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					<Stack direction="row" spacing={2}>
						<TextField label="Number of rooms" type="number" value={roomCount} onChange={(e) => setRoomCount(e.target.value)} required fullWidth slotProps={{ htmlInput: { min: 1, max: 100 } }} />
						<TextField label="Beds in each room" type="number" value={bedCount} onChange={(e) => setBedCount(e.target.value)} required fullWidth slotProps={{ htmlInput: { min: 1, max: 100 } }} />
					</Stack>
					<TextField label={several ? "First room number" : "Room number"} placeholder="101" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} required fullWidth />
					<FloorSelect value={floor} onChange={setFloor} />
					<TextField label="Room type (optional)" placeholder="Dormitory" value={roomType} onChange={(e) => setRoomType(e.target.value)} fullWidth />
					{rooms * beds > 1000 && <Alert severity="warning">You can add up to 1000 beds at a time. Add the rooms in smaller groups.</Alert>}
					{several && countsOk && roomNumber.trim() !== "" && (
						<Alert severity={range ? "info" : "warning"}>
							{range ? `Adds rooms ${range}, ${rooms * beds} beds in all.` : "The first room number must end in a number, such as 101 or A-1."}
						</Alert>
					)}
					{error && <Alert severity="error">{error}</Alert>}
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || roomNumber.trim() === "" || !countsOk || (several && !range)}>
					Save
				</Button>
			</DialogActions>
		</Dialog>
	);
}

/** `adding` opens the Add warden form, which is started from the page's menu. */
function WardensTab({ hostel, canSetup, adding, onAddingEnd }: { hostel: HostelResponse; canSetup: boolean; adding: boolean; onAddingEnd: () => void }) {
	const [wardens, setWardens] = useState<WardenResponse[]>([]);
	const [staff, setStaff] = useState<{ id: number; name: string }[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [ending, setEnding] = useState<WardenResponse | null>(null);
	const [staffId, setStaffId] = useState("");
	const [role, setRole] = useState<WardenRole>("WARDEN");
	const [date, setDate] = useState(todayIso());
	const [submitting, setSubmitting] = useState(false);

	const load = useCallback(() => {
		listWardens(hostel.id)
			.then(setWardens)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the wardens"));
	}, [hostel.id]);

	useEffect(load, [load]);

	useEffect(() => {
		if (!canSetup) return;
		listWardenOptions(hostel.id)
			.then((options) => setStaff(options.map((o) => ({ id: o.staffProfileId, name: o.name }))))
			.catch((err) => setError(err instanceof ApiError ? err.message : "Could not load the staff list"));
	}, [canSetup, hostel.id]);

	async function submit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			if (ending) await endWarden(ending.id, date);
			else await addWarden(hostel.id, { staffProfileId: Number(staffId), role, fromDate: date });
			closeDialog();
			load();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Could not save");
		} finally {
			setSubmitting(false);
		}
	}

	useEffect(() => {
		if (!adding) return;
		setStaffId("");
		setRole("WARDEN");
		setDate(todayIso());
		setError(null);
	}, [adding]);

	function openEnd(warden: WardenResponse) {
		setEnding(warden);
		setDate(todayIso());
		setError(null);
	}

	function closeDialog() {
		onAddingEnd();
		setEnding(null);
		setError(null);
	}

	return (
		<Paper sx={{ p: 2 }}>
			<Stack spacing={2}>
				{error && !adding && !ending && <Alert severity="error">{error}</Alert>}
				{wardens.length === 0 ? (
					<Alert severity="info">No wardens yet.</Alert>
				) : (
					<TableContainer>
						<Table size="small">
							<TableHead>
								<TableRow>
									<TableCell>Name</TableCell>
									<TableCell>Role</TableCell>
									<TableCell>From</TableCell>
									<TableCell>Until</TableCell>
									{canSetup && <TableCell />}
								</TableRow>
							</TableHead>
							<TableBody>
								{wardens.map((w) => (
									<TableRow key={w.id}>
										<TableCell>{w.staffName}</TableCell>
										<TableCell>{ROLE_LABEL[w.role]}</TableCell>
										<TableCell>{w.fromDate}</TableCell>
										<TableCell>{w.toDate ?? "Current"}</TableCell>
										{canSetup && <TableCell align="right">{w.toDate === null && <MoreMenu label={`Actions for ${w.staffName}`} actions={[{ label: "End duty", onClick: () => openEnd(w) }]} />}</TableCell>}
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				)}
			</Stack>
			<Dialog open={adding || ending !== null} onClose={closeDialog} component="form" onSubmit={submit} fullWidth maxWidth="xs">
				<DialogTitle>{ending ? `End duty for ${ending.staffName}` : "Add warden"}</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{!ending && (
							<>
								<TextField select label="Staff member" value={staffId} onChange={(e) => setStaffId(e.target.value)} required fullWidth>
									{staff.map((s) => (
										<MenuItem key={s.id} value={String(s.id)}>
											{s.name}
										</MenuItem>
									))}
								</TextField>
								<TextField select label="Role" value={role} onChange={(e) => setRole(e.target.value as WardenRole)} fullWidth>
									{(Object.keys(ROLE_LABEL) as WardenRole[]).map((key) => (
										<MenuItem key={key} value={key}>
											{ROLE_LABEL[key]}
										</MenuItem>
									))}
								</TextField>
							</>
						)}
						<TextField label={ending ? "Last day" : "From date"} type="date" value={date} onChange={(e) => setDate(e.target.value)} required fullWidth slotProps={{ inputLabel: { shrink: true } }} />
						{error && <Alert severity="error">{error}</Alert>}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={closeDialog}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || (!ending && staffId === "")}>
						Save
					</Button>
				</DialogActions>
			</Dialog>
		</Paper>
	);
}
