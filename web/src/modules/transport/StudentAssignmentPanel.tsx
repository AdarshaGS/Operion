import { useEffect, useState, type FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ApiError } from "../../api/client";
import { Can } from "../../auth/Can";
import { listStudentEnrollments } from "../../api/enrollments";
import { type PersonResponse, listPersons } from "../../api/persons";
import { listRouteStops, listRoutes, type RouteResponse, type RouteStopResponse } from "../../api/transportRoutes";
import {
	assignStudentTransport,
	endStudentAssignment,
	listStudentAssignment,
	type StudentTransportAssignmentResponse,
} from "../../api/transportAssignments";
import { listStudents, type StudentResponse } from "../../api/students";
import { listSchoolClasses } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import { listFeeStructureGroups } from "../../api/feeStructureGroups";
import { listFeeStructures, type FeeStructureResponse } from "../../api/feeStructures";
import { listFeeCategories, type FeeCategoryResponse } from "../../api/feeCategories";

export function StudentAssignmentPanel() {
	const [students, setStudents] = useState<StudentResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [studentId, setStudentId] = useState("");
	const [enrollmentId, setEnrollmentId] = useState<number | null>(null);

	const [routes, setRoutes] = useState<RouteResponse[]>([]);
	const [stops, setStops] = useState<RouteStopResponse[]>([]);
	const [routeId, setRouteId] = useState("");
	const [routeStopId, setRouteStopId] = useState("");
	const [usesPickup, setUsesPickup] = useState(true);
	const [usesDrop, setUsesDrop] = useState(true);
	const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));

	const [feeCategories, setFeeCategories] = useState<FeeCategoryResponse[]>([]);
	const [transportFeeStructures, setTransportFeeStructures] = useState<FeeStructureResponse[]>([]);
	const [feeStructureId, setFeeStructureId] = useState("");

	const [assignment, setAssignment] = useState<StudentTransportAssignmentResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		listStudents().then(setStudents).catch(() => {});
		listPersons().then(setPersons).catch(() => {});
		listRoutes().then(setRoutes).catch(() => {});
		listFeeCategories().then(setFeeCategories).catch(() => {});
	}, []);

	useEffect(() => {
		setEnrollmentId(null);
		setAssignment(null);
		setTransportFeeStructures([]);
		setFeeStructureId("");
		if (!studentId) return;
		// Refetch routes each time a student is picked, not just at mount - a route added
		// in the sibling RoutesPanel on the same page must show up here without a remount.
		listRoutes().then(setRoutes).catch(() => {});
		listStudentEnrollments(Number(studentId))
			.then((enrollments) => {
				const current = enrollments.find((e) => e.current);
				if (!current) {
					setError("This student has no current enrolment.");
					return;
				}
				setEnrollmentId(current.id);
				loadTransportFeeStructures(current.academicYearId, current.sectionId);
				return listStudentAssignment(current.id);
			})
			.then((assignments) => {
				if (assignments && assignments.length > 0) setAssignment(assignments[0]);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load student"));
	}, [studentId]);

	// Resolves the enrollment's class (same list+find tradeoff as FeeCollectionPage - no
	// GET-by-id for Section/SchoolClass yet), then surfaces only Transport-typed fee
	// structures already configured for that class/year (#285), so admins pick from the
	// right list instead of every fee structure in the school.
	async function loadTransportFeeStructures(academicYearId: number, sectionId: number) {
		try {
			const classes = await listSchoolClasses(academicYearId);
			let schoolClassId: number | null = null;
			for (const schoolClass of classes) {
				const sections: SectionResponse[] = await listSections(schoolClass.id);
				if (sections.some((s) => s.id === sectionId)) {
					schoolClassId = schoolClass.id;
					break;
				}
			}
			if (!schoolClassId) return;
			const groups = await listFeeStructureGroups(academicYearId, schoolClassId);
			const structuresByGroup = await Promise.all(groups.map((group) => listFeeStructures(group.id)));
			const structures = structuresByGroup.flat();
			setTransportFeeStructures(structures);
		} catch {
			// Non-critical to the assignment flow - leave the fee structure picker empty.
		}
	}

	function categoryType(feeCategoryId: number): string {
		return feeCategories.find((c) => c.id === feeCategoryId)?.categoryType ?? "GENERAL";
	}

	useEffect(() => {
		setRouteStopId("");
		if (!routeId) {
			setStops([]);
			return;
		}
		listRouteStops(Number(routeId)).then(setStops).catch(() => {});
	}, [routeId]);

	function studentLabel(student: StudentResponse): string {
		const person = persons.find((p) => p.id === student.personId);
		return person ? `${person.firstName} ${person.lastName} (${student.admissionNumber})` : student.admissionNumber;
	}

	function routeName(id: number): string {
		return routes.find((r) => r.id === id)?.name ?? `Route #${id}`;
	}

	async function handleAssign(event: FormEvent) {
		event.preventDefault();
		if (!enrollmentId) return;
		setSubmitting(true);
		try {
			const created = await assignStudentTransport({
				studentEnrollmentId: enrollmentId,
				routeId: Number(routeId),
				routeStopId: Number(routeStopId),
				usesPickup,
				usesDrop,
				effectiveFrom,
				feeStructureId: feeStructureId ? Number(feeStructureId) : null,
			});
			setAssignment(created);
			setFeeStructureId("");
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to assign transport");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleEnd() {
		if (!assignment) return;
		setSubmitting(true);
		try {
			const ended = await endStudentAssignment(assignment.id, new Date().toISOString().slice(0, 10));
			setAssignment(ended);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to end assignment");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Paper sx={{ p: 3 }}>
			<Stack spacing={2}>
				<Typography variant="h6">Student transport</Typography>

				<TextField select label="Student" value={studentId} onChange={(e) => setStudentId(e.target.value)} sx={{ maxWidth: 400 }}>
					{students.map((student) => (
						<MenuItem key={student.id} value={student.id}>
							{studentLabel(student)}
						</MenuItem>
					))}
				</TextField>

				{error && <Alert severity="error">{error}</Alert>}

				{enrollmentId && assignment && assignment.status === "ACTIVE" && (
					<Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
						<Typography>
							{routeName(assignment.routeId)} — {assignment.usesPickup ? "Pickup" : ""}
							{assignment.usesPickup && assignment.usesDrop ? " & " : ""}
							{assignment.usesDrop ? "Drop" : ""} — active since {assignment.effectiveFrom}
							{assignment.effectiveTo ? ` until ${assignment.effectiveTo}` : ""}
						</Typography>
						<Chip label={assignment.status} size="small" />
						<Can anyOf={["TRANSPORT_ASSIGNMENT_MANAGE"]}>
							<Button size="small" color="error" onClick={handleEnd} disabled={submitting}>
								End assignment
							</Button>
						</Can>
					</Box>
				)}

				<Can anyOf={["TRANSPORT_ASSIGNMENT_MANAGE"]}>
					{enrollmentId && (!assignment || assignment.status !== "ACTIVE") && (
						<Stack spacing={2} component="form" onSubmit={handleAssign} sx={{ maxWidth: 400 }}>
							<TextField select label="Route" value={routeId} onChange={(e) => setRouteId(e.target.value)} required fullWidth>
								{routes.map((route) => (
									<MenuItem key={route.id} value={route.id}>
										{route.name}
									</MenuItem>
								))}
							</TextField>
							<TextField
								select
								label="Stop"
								value={routeStopId}
								onChange={(e) => setRouteStopId(e.target.value)}
								required
								disabled={!routeId}
								fullWidth
							>
								{stops.map((stop) => (
									<MenuItem key={stop.id} value={stop.id}>
										{stop.stopName}
									</MenuItem>
								))}
							</TextField>
							<Box sx={{ display: "flex", gap: 2 }}>
								<FormControlLabel control={<Checkbox checked={usesPickup} onChange={(e) => setUsesPickup(e.target.checked)} />} label="Pickup" />
								<FormControlLabel control={<Checkbox checked={usesDrop} onChange={(e) => setUsesDrop(e.target.checked)} />} label="Drop" />
							</Box>
							<TextField
								select
								label="Transport fee (optional)"
								value={feeStructureId}
								onChange={(e) => setFeeStructureId(e.target.value)}
								fullWidth
								helperText={
									transportFeeStructures.filter((s) => categoryType(s.feeCategoryId) === "TRANSPORT").length === 0
										? "No Transport fee structure set up for this student's class yet"
										: undefined
								}
							>
								<MenuItem value="">None</MenuItem>
								{transportFeeStructures
									.filter((s) => categoryType(s.feeCategoryId) === "TRANSPORT")
									.map((structure) => (
										<MenuItem key={structure.id} value={structure.id}>
											{`Fee structure #${structure.id} — ₹${structure.amount}`}
										</MenuItem>
									))}
							</TextField>
							<TextField
								label="Effective from"
								type="date"
								value={effectiveFrom}
								onChange={(e) => setEffectiveFrom(e.target.value)}
								required
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
							<Box>
								<Button type="submit" variant="contained" disabled={submitting || !routeStopId}>
									Assign
								</Button>
							</Box>
						</Stack>
					)}
				</Can>
			</Stack>
		</Paper>
	);
}
