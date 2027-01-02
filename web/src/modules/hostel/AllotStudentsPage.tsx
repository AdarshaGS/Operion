import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { applyFee } from "../../api/feeStructures";
import {
	allotStudents,
	freeBedsOf,
	listCandidates,
	listHostelFees,
	listHostels,
	listRooms,
	type CandidateResponse,
	type HostelFeeResponse,
	type HostelResponse,
	type RoomResponse,
} from "../../api/hostels";
import { useAuth } from "../../auth/AuthContext";
import { CompactFilterBar } from "../../components/CompactFilterBar";
import { todayIso } from "../../layout/selectedDate";
import { currency } from "../fees/money";

/** The server takes at most this many students in one go. */
const MAX_STUDENTS = 200;
const NO_FEE = "none";

const className = (c: CandidateResponse) => `${c.className} ${c.sectionName}`;
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const messageOf = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Gives students beds, and the hostel fee with them. `?bed=` fills that one bed; otherwise the next free ones. */
export function AllotStudentsPage() {
	const hostelId = Number(useParams().id);
	const bedParam = useSearchParams()[0].get("bed");
	const bedId = bedParam === null ? null : Number(bedParam);
	const navigate = useNavigate();
	const { hasPermission, isModuleEnabled, permissionsLoaded } = useAuth();
	const canAllocate = hasPermission("HOSTEL_ALLOCATE");
	const feesOn = isModuleEnabled("FEES");
	// The same three the server asks for when an amount is set.
	const canSetAmount = ["FEE_STRUCTURE_MANAGE", "FEE_ASSIGNMENT_MANAGE", "FEE_INVOICE_MANAGE"].every(hasPermission);

	const [hostel, setHostel] = useState<HostelResponse | null>(null);
	const [rooms, setRooms] = useState<RoomResponse[] | null>(null);
	const [candidates, setCandidates] = useState<CandidateResponse[] | null>(null);
	const [fees, setFees] = useState<HostelFeeResponse[] | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);

	const [picked, setPicked] = useState<number[]>([]);
	const [roomId, setRoomId] = useState("");
	const [classFilter, setClassFilter] = useState("");
	const [search, setSearch] = useState("");
	const [date, setDate] = useState(todayIso());
	const [feeChoice, setFeeChoice] = useState("");
	const [amount, setAmount] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [genderConfirmed, setGenderConfirmed] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const hostelPath = `/hostel/${hostelId}`;

	const loadFees = useCallback(() => listHostelFees(hostelId).then(setFees), [hostelId]);

	useEffect(() => {
		if (!canAllocate) return;
		const failed = (err: unknown) => setLoadError(messageOf(err, "Could not load the hostel"));
		listHostels()
			.then((items) => setHostel(items.find((h) => h.id === hostelId) ?? null))
			.catch(failed);
		listRooms(hostelId).then(setRooms).catch(failed);
		listCandidates(hostelId).then(setCandidates).catch(failed);
		if (feesOn) loadFees().catch(failed);
	}, [hostelId, canAllocate, feesOn, loadFees]);

	const freeBeds = useMemo(() => freeBedsOf(rooms ?? []), [rooms]);
	const bed = bedId === null ? null : freeBeds.find((b) => b.bedId === bedId);
	const freeRooms = useMemo(() => {
		const counts = new Map<number, { roomNumber: string; free: number }>();
		for (const b of freeBeds) counts.set(b.roomId, { roomNumber: b.roomNumber, free: (counts.get(b.roomId)?.free ?? 0) + 1 });
		return [...counts.entries()];
	}, [freeBeds]);
	const classes = useMemo(() => [...new Set((candidates ?? []).map(className))].sort(byName), [candidates]);

	const free = bedId !== null ? (bed ? 1 : 0) : roomId === "" ? freeBeds.length : (freeRooms.find(([id]) => String(id) === roomId)?.[1].free ?? 0);
	const limit = Math.min(free, MAX_STUDENTS);
	const term = search.trim().toLowerCase();
	const shown = (candidates ?? []).filter(
		(c) => (classFilter === "" || className(c) === classFilter) && (term === "" || `${c.studentName} ${c.admissionNumber}`.toLowerCase().includes(term)),
	);
	const chosen = (candidates ?? []).filter((c) => picked.includes(c.studentId));
	const unrecorded = chosen.filter((c) => !c.genderRecorded);
	const tooMany = picked.length > limit;

	const fee = fees?.find((f) => String(f.feeCategoryId) === feeChoice) ?? null;
	const amountOf = (c: CandidateResponse) => fee?.amounts.find((a) => a.schoolClassId === c.schoolClassId)?.amount;
	const unpriced = fee ? chosen.filter((c) => amountOf(c) === undefined) : [];
	const unpricedClasses = [...new Set(unpriced.map((c) => c.className))].sort(byName);
	const newAmount = Number(amount);
	const newAmountOk = /^\d+(\.\d{1,2})?$/.test(amount.trim()) && newAmount > 0;
	const feeReady = !feesOn || fees?.length === 0 || feeChoice === NO_FEE || (fee !== null && (unpriced.length === 0 || (canSetAmount && newAmountOk && dueDate !== "")));
	const total = fee && (unpriced.length === 0 || newAmountOk) ? chosen.reduce((sum, c) => sum + (amountOf(c) ?? newAmount), 0) : null;

	function toggle(studentId: number) {
		setGenderConfirmed(false);
		setPicked((ids) => (ids.includes(studentId) ? ids.filter((id) => id !== studentId) : [...ids, studentId]));
	}

	/** Adds the students on show, top to bottom, until the free beds run out. */
	function selectShown() {
		setGenderConfirmed(false);
		setPicked((ids) => [...ids, ...shown.map((c) => c.studentId).filter((id) => !ids.includes(id)).slice(0, Math.max(0, limit - ids.length))]);
	}

	/** Sets the amount for the classes that have none. Nobody is charged by this; false when a class was refused. */
	async function setMissingAmounts(categoryId: number): Promise<boolean> {
		for (const academicYearId of new Set(unpriced.map((c) => c.academicYearId))) {
			const schoolClassIds = [...new Set(unpriced.filter((c) => c.academicYearId === academicYearId).map((c) => c.schoolClassId))];
			const result = await applyFee({
				academicYearId,
				feeCategoryId: categoryId,
				amount: newAmount,
				installments: [{ installmentNumber: 1, dueDate, amount: newAmount }],
				appliesTo: "CLASS",
				schoolClassIds,
				studentIds: [],
				campusId: hostel?.campusId ?? null,
				dryRun: false,
			});
			const refused = result.classes.filter((c) => c.status === "CONFLICT" || c.status === "FAILED");
			if (refused.length > 0) {
				setError(`The hostel fee could not be set, so nobody was allotted. ${refused.map((c) => `${c.classLabel}: ${c.message ?? "not saved"}`).join(" ")}`);
				return false;
			}
		}
		return true;
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			if (fee && unpriced.length > 0) {
				let saved = false;
				try {
					saved = await setMissingAmounts(fee.feeCategoryId);
				} finally {
					// Some classes may have been saved even when others were refused.
					await loadFees().catch(() => undefined);
				}
				if (!saved) return;
			}
			await allotStudents(hostelId, {
				roomId: bedId !== null || roomId === "" ? null : Number(roomId),
				bedId,
				studentIds: picked,
				fromDate: date,
				feeCategoryId: fee?.feeCategoryId ?? null,
				genderConfirmed,
			});
			navigate(hostelPath);
		} catch (err) {
			setError(messageOf(err, "Could not allot the beds"));
		} finally {
			setSubmitting(false);
		}
	}

	if (permissionsLoaded && !canAllocate) return <Navigate to={hostelPath} replace />;

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", alignItems: "center" }}>
				<IconButton aria-label="Back to hostel" onClick={() => navigate(hostelPath)} sx={{ ml: -1, mr: 0.5 }}>
					<ArrowBackIcon />
				</IconButton>
				<Box>
					<Typography variant="h5" component="h1">
						{bedId === null ? "Allot students" : bed ? `Allot room ${bed.roomNumber}, bed ${bed.bedLabel}` : "Allot bed"}
					</Typography>
					{hostel && <Typography color="text.secondary">{hostel.name}</Typography>}
				</Box>
				{/* Outside the form, so Enter in the search never allots. */}
				<Box sx={{ ml: "auto" }}>
					<CompactFilterBar
						iconOnly
						inlineFilters
						searchValue={search}
						onSearchChange={setSearch}
						searchLabel="Search students"
						activeFilters={classFilter === "" ? [] : [{ key: "class", label: `Class: ${classFilter}`, onDelete: () => setClassFilter("") }]}
					>
						<TextField
							select
							size="small"
							label="Class"
							value={classFilter}
							onChange={(e) => setClassFilter(e.target.value)}
							sx={{ width: 180 }}
							slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
						>
							<MenuItem value="">All classes</MenuItem>
							{classes.map((name) => (
								<MenuItem key={name} value={name}>
									{name}
								</MenuItem>
							))}
						</TextField>
					</CompactFilterBar>
				</Box>
			</Box>
			{loadError && <Alert severity="error">{loadError}</Alert>}
			{rooms !== null && free === 0 && roomId === "" && <Alert severity="info">{bedId === null ? "No beds are free in this hostel." : "This bed is no longer free."}</Alert>}

			<Box component="form" onSubmit={handleSubmit} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0, 3fr) minmax(0, 2fr)" }, gap: 2, alignItems: "start" }}>
				<Paper sx={{ p: 2 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="body2" color={tooMany ? "error" : "text.secondary"}>
								{picked.length} selected for {free} free {free === 1 ? "bed" : "beds"}
								{tooMany && free > MAX_STUDENTS ? `, up to ${MAX_STUDENTS} at a time` : ""}
							</Typography>
							<Box>
								{picked.length > 0 && (
									<Button size="small" onClick={() => { setPicked([]); setGenderConfirmed(false); }}>
										Clear
									</Button>
								)}
								{bedId === null && (
									<Button size="small" onClick={selectShown} disabled={shown.length === 0 || picked.length >= limit}>
										Select to fill beds
									</Button>
								)}
							</Box>
						</Box>
						{candidates !== null && shown.length === 0 && (
							<Alert severity="info">{candidates.length === 0 ? "No students are waiting for a bed in this hostel." : "No students match."}</Alert>
						)}
						{shown.length > 0 && (
							<Box sx={{ maxHeight: "60vh", overflowY: "auto", border: 1, borderColor: "divider", borderRadius: 1, px: 1.5 }}>
								{shown.map((c) => (
									<FormControlLabel
										key={c.studentId}
										sx={{ display: "flex" }}
										control={<Checkbox size="small" checked={picked.includes(c.studentId)} onChange={() => toggle(c.studentId)} />}
										label={`${c.studentName} (${c.admissionNumber}) - ${className(c)}`}
									/>
								))}
							</Box>
						)}
					</Stack>
				</Paper>

				<Paper sx={{ p: 2 }}>
					<Stack spacing={2}>
						{bedId === null && (
							<TextField
								select
								label="Room"
								value={roomId}
								onChange={(e) => setRoomId(e.target.value)}
								fullWidth
								slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
							>
								<MenuItem value="">Any room ({freeBeds.length} free)</MenuItem>
								{freeRooms.map(([id, room]) => (
									<MenuItem key={id} value={String(id)}>
										Room {room.roomNumber} ({room.free} free)
									</MenuItem>
								))}
							</TextField>
						)}
						<TextField
							label="From date"
							type="date"
							value={date}
							onChange={(e) => setDate(e.target.value)}
							required
							fullWidth
							slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
						/>
						{feesOn && fees?.length === 0 && <Alert severity="info">No hostel fee exists yet. To charge one, add a fee category of type Hostel in Fees.</Alert>}
						{feesOn && fees !== null && fees.length > 0 && (
							<TextField select label="Hostel fee" value={feeChoice} onChange={(e) => setFeeChoice(e.target.value)} required fullWidth>
								{fees.map((f) => (
									<MenuItem key={f.feeCategoryId} value={String(f.feeCategoryId)}>
										{f.name}
									</MenuItem>
								))}
								<MenuItem value={NO_FEE}>No fee</MenuItem>
							</TextField>
						)}
						{unpriced.length > 0 &&
							(canSetAmount ? (
								<>
									<Typography variant="body2" color="text.secondary">
										No amount is set yet for {unpricedClasses.join(", ")}. Enter it here and it is saved as the hostel fee of {unpricedClasses.length === 1 ? "that class" : "those classes"} this year, paid in one
										go. For installments, use Add fee in Fees instead.
									</Typography>
									<TextField
										label="Amount per student"
										value={amount}
										onChange={(e) => setAmount(e.target.value)}
										error={amount !== "" && !newAmountOk}
										helperText={amount !== "" && !newAmountOk ? "Enter an amount above 0, with up to 2 decimals" : undefined}
										required
										fullWidth
										slotProps={{ htmlInput: { inputMode: "decimal" } }}
									/>
									<TextField
										label="Due date"
										type="date"
										value={dueDate}
										onChange={(e) => setDueDate(e.target.value)}
										required
										fullWidth
										slotProps={{ inputLabel: { shrink: true } }}
									/>
								</>
							) : (
								<Alert severity="warning">
									No amount is set yet for {unpricedClasses.join(", ")}. Ask someone who manages fees to set it, or choose No fee.
								</Alert>
							))}
						{total !== null && chosen.length > 0 && (
							<Typography variant="body2">
								{chosen.length} {chosen.length === 1 ? "student" : "students"}, {currency(total)} in hostel fees.
							</Typography>
						)}
						{unrecorded.length > 0 && (
							<Alert severity="warning">
								<FormControlLabel
									control={<Checkbox checked={genderConfirmed} onChange={(e) => setGenderConfirmed(e.target.checked)} />}
									label={`Gender is not recorded for ${unrecorded.map((c) => c.studentName).join(", ")}. I confirm they can stay in this hostel.`}
								/>
							</Alert>
						)}
						{error && <Alert severity="error">{error}</Alert>}
						<Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
							<Button onClick={() => navigate(hostelPath)}>Cancel</Button>
							<Button type="submit" variant="contained" disabled={submitting || picked.length === 0 || tooMany || !feeReady || (unrecorded.length > 0 && !genderConfirmed)}>
								{picked.length > 1 ? `Allot ${picked.length} students` : "Allot"}
							</Button>
						</Box>
					</Stack>
				</Paper>
			</Box>
		</Stack>
	);
}
