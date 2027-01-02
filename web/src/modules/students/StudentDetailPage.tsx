import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import HourglassEmptyIcon from "@mui/icons-material/HourglassEmpty";
import { listAcademicYears, type AcademicYearResponse } from "../../api/academicYears";
import { Can } from "../../auth/Can";
import { ModuleEnabled } from "../../auth/ModuleEnabled";
import { StudentHostelCard } from "../hostel/StudentHostelCard";
import { ApiError } from "../../api/client";
import {
	createEnrollment,
	listStudentEnrollments,
	type StudentEnrollmentResponse,
} from "../../api/enrollments";
import { getPerson, updatePerson, updatePersonPhoto, type PersonResponse } from "../../api/persons";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import { getStudent, updateStudent, type StudentResponse } from "../../api/students";
import { uploadAsset } from "../../api/assets";
import { CustomFieldsDisplay, CustomFieldsFormSection } from "../../components/CustomFieldsFormSection";
import { BorrowerLoanHistoryPanel } from "../library/BorrowerLoanHistoryPanel";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useCampusFiltered, useSelectedCampusId } from "../../layout/selectedCampus";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";
import { AdmissionFeeCard } from "./AdmissionFeeCard";
import { AdmissionFeePreview } from "./AdmissionFeePreview";
import { StudentAttendanceSummaryPanel } from "./StudentAttendanceSummaryPanel";
import { StudentGuardiansPanel } from "./StudentGuardiansPanel";
import { StudentSuspensionPanel } from "./StudentSuspensionPanel";
import { suspensionLabel, type StudentSuspensionResponse } from "../../api/studentSuspensions";
import { AssetAvatar } from "../../components/AssetImage";
import { StudentRecordsDrawer } from "./StudentRecordsDrawer";
import { isRecordsTab, useAvailableRecordsTabs, type RecordsTab } from "./studentRecordsTabs";

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
	return (
		<Box>
			<Typography variant="caption" color="text.secondary">
				{label}
			</Typography>
			<Typography variant="body1">{value ?? "—"}</Typography>
		</Box>
	);
}

interface EnrollDialogProps {
	open: boolean;
	onClose: () => void;
	onEnrolled: () => void;
	studentId: number;
}

/** Student.status only moves ADMITTED -> ACTIVE via enrollment (see Student.java) - until
 * now, that transition had no UI at all (enrollStudent existed only as a raw API call the
 * e2e suite's own seeding used - see e2e/api/organisations.ts). This is the minimal form:
 * academic year -> class -> section, the same drill-down FeesPage/AttendancePage already
 * use for scoping to a section. */
function EnrollDialog({ open, onClose, onEnrolled, studentId }: EnrollDialogProps) {
	const classLabel = useSchoolClassLabel();
	const selectedCampusId = useSelectedCampusId();
	const topBarYearId = useSelectedAcademicYearId();
	const [academicYears, setAcademicYears] = useState<AcademicYearResponse[]>([]);
	const [schoolClasses, setSchoolClasses] = useState<SchoolClassResponse[]>([]);
	// Only the class picker in this dialog is campus-limited; the student's own enrolment/class display is not.
	const campusClasses = useCampusFiltered(schoolClasses);
	const [sections, setSections] = useState<SectionResponse[]>([]);
	const [academicYearId, setAcademicYearId] = useState("");
	const [schoolClassId, setSchoolClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [rollNumber, setRollNumber] = useState("");
	const [enrolledDate, setEnrolledDate] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open) return;
		listAcademicYears().then(setAcademicYears).catch(() => {});
	}, [open]);

	// Default the year to the one picked in the top bar (classes are then listed for that year and the top-bar campus).
	useEffect(() => {
		if (open && topBarYearId !== null && !academicYearId) setAcademicYearId(String(topBarYearId));
	}, [open, topBarYearId, academicYearId]);

	useEffect(() => {
		setSchoolClassId("");
		setSchoolClasses([]);
		if (!academicYearId) return;
		listSchoolClasses(Number(academicYearId)).then(setSchoolClasses).catch(() => {});
	}, [academicYearId]);

	// A class picked under another campus is dropped when the campus changes (which also clears its section).
	useEffect(() => {
		if (schoolClassId && !campusClasses.some((c) => String(c.id) === String(schoolClassId))) setSchoolClassId("");
	}, [campusClasses, schoolClassId]);

	useEffect(() => {
		setSectionId("");
		setSections([]);
		if (!schoolClassId) return;
		listSections(Number(schoolClassId)).then(setSections).catch(() => {});
	}, [schoolClassId]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			await createEnrollment(studentId, {
				academicYearId: Number(academicYearId),
				sectionId: Number(sectionId),
				rollNumber: rollNumber ? Number(rollNumber) : null,
				enrolledDate,
			});
			onEnrolled();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to enrol student");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="xs">
			<DialogTitle>Enrol student</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<TextField select label="Academic year" value={academicYearId} onChange={(e) => setAcademicYearId(e.target.value)} required fullWidth>
						{academicYears.map((year) => (
							<MenuItem key={year.id} value={year.id}>
								{year.name}
							</MenuItem>
						))}
					</TextField>
					<TextField
						select
						label="Class"
						value={schoolClassId}
						onChange={(e) => setSchoolClassId(e.target.value)}
						required
						fullWidth
						disabled={!academicYearId}
					>
						{campusClasses.map((schoolClass) => (
							<MenuItem key={schoolClass.id} value={schoolClass.id}>
								{classLabel(schoolClass)}
							</MenuItem>
						))}
					</TextField>
					{selectedCampusId !== null && schoolClasses.length > 0 && campusClasses.length === 0 && (
						<Alert severity="info">No classes in the selected campus.</Alert>
					)}
					<TextField
						select
						label="Section"
						value={sectionId}
						onChange={(e) => setSectionId(e.target.value)}
						required
						fullWidth
						disabled={!schoolClassId}
					>
						{sections.map((section) => (
							<MenuItem key={section.id} value={section.id}>
								{section.name}
							</MenuItem>
						))}
					</TextField>
					<AdmissionFeePreview academicYearId={academicYearId} sectionId={sectionId} />
					<TextField label="Roll number" type="number" value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} fullWidth />
					<TextField
						label="Enrolled date"
						type="date"
						value={enrolledDate}
						onChange={(e) => setEnrolledDate(e.target.value)}
						required
						slotProps={{ inputLabel: { shrink: true } }}
						fullWidth
					/>
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || !sectionId}>
					Enrol
				</Button>
			</DialogActions>
		</Dialog>
	);
}

interface EditStudentDialogProps {
	open: boolean;
	onClose: () => void;
	onSaved: () => void;
	student: StudentResponse;
	person: PersonResponse;
}

/** studentId/admissionNumber/admissionDate stay read-only here - see
 * UpdateStudentRequest's comment for why. Person + Student are separate entities/API
 * calls, but one form/one Save keeps this from reading like two unrelated edits. */
function EditStudentDialog({ open, onClose, onSaved, student, person }: EditStudentDialogProps) {
	const [firstName, setFirstName] = useState(person.firstName);
	const [lastName, setLastName] = useState(person.lastName ?? "");
	const [dateOfBirth, setDateOfBirth] = useState(person.dateOfBirth ?? "");
	const [gender, setGender] = useState(person.gender ?? "");
	const [phone, setPhone] = useState(person.phone ?? "");
	const [email, setEmail] = useState(person.email ?? "");
	const [address, setAddress] = useState(person.address ?? "");

	const [previousSchool, setPreviousSchool] = useState(student.previousSchool ?? "");
	const [bloodGroup, setBloodGroup] = useState(student.bloodGroup ?? "");
	const [category, setCategory] = useState(student.category ?? "");
	const [nationality, setNationality] = useState(student.nationality ?? "");
	const [remarks, setRemarks] = useState(student.remarks ?? "");
	const [medicalAlerts, setMedicalAlerts] = useState(student.medicalAlerts ?? "");
	const [emergencyContactName, setEmergencyContactName] = useState(student.emergencyContactName ?? "");
	const [emergencyContactPhone, setEmergencyContactPhone] = useState(student.emergencyContactPhone ?? "");
	const [customFields, setCustomFields] = useState<Record<string, unknown>>(student.customFields ?? {});

	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!open) return;
		setFirstName(person.firstName);
		setLastName(person.lastName ?? "");
		setDateOfBirth(person.dateOfBirth ?? "");
		setGender(person.gender ?? "");
		setPhone(person.phone ?? "");
		setEmail(person.email ?? "");
		setAddress(person.address ?? "");
		setPreviousSchool(student.previousSchool ?? "");
		setBloodGroup(student.bloodGroup ?? "");
		setCategory(student.category ?? "");
		setNationality(student.nationality ?? "");
		setRemarks(student.remarks ?? "");
		setMedicalAlerts(student.medicalAlerts ?? "");
		setEmergencyContactName(student.emergencyContactName ?? "");
		setEmergencyContactPhone(student.emergencyContactPhone ?? "");
		setCustomFields(student.customFields ?? {});
		setError(null);
	}, [open, person, student]);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);
		try {
			await Promise.all([
				updatePerson(person.id, {
					firstName,
					lastName,
					dateOfBirth: dateOfBirth || null,
					gender: gender || null,
					phone: phone || null,
					email: email || null,
					address: address || null,
				}),
				updateStudent(student.id, {
					admissionSource: student.admissionSource,
					previousSchool: previousSchool || null,
					tcNumber: student.tcNumber,
					entranceScore: student.entranceScore,
					bloodGroup: bloodGroup || null,
					category: category || null,
					nationality: nationality || null,
					remarks: remarks || null,
					medicalAlerts: medicalAlerts || null,
					emergencyContactName: emergencyContactName || null,
					emergencyContactPhone: emergencyContactPhone || null,
					customFields,
				}),
			]);
			onSaved();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to save changes");
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Dialog open={open} onClose={onClose} component="form" onSubmit={handleSubmit} fullWidth maxWidth="sm">
			<DialogTitle>Edit student details</DialogTitle>
			<DialogContent>
				<Stack spacing={2} sx={{ mt: 1 }}>
					{error && <Alert severity="error">{error}</Alert>}
					<Typography variant="subtitle2">Person details</Typography>
					<Grid container spacing={2}>
						<Grid size={6}>
							<TextField label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField
								label="Date of birth"
								type="date"
								value={dateOfBirth}
								onChange={(e) => setDateOfBirth(e.target.value)}
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
						</Grid>
						<Grid size={6}>
							<TextField label="Gender" value={gender} onChange={(e) => setGender(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} fullWidth />
						</Grid>
						<Grid size={12}>
							<TextField label="Home address" value={address} onChange={(e) => setAddress(e.target.value)} fullWidth multiline rows={2} />
						</Grid>
					</Grid>

					<Typography variant="subtitle2">Admission details</Typography>
					<Grid container spacing={2}>
						<Grid size={6}>
							<TextField label="Previous school" value={previousSchool} onChange={(e) => setPreviousSchool(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Blood group" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Category" value={category} onChange={(e) => setCategory(e.target.value)} fullWidth />
						</Grid>
						<Grid size={6}>
							<TextField label="Nationality" value={nationality} onChange={(e) => setNationality(e.target.value)} fullWidth />
						</Grid>
						<Grid size={12}>
							<TextField label="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} fullWidth multiline rows={2} />
						</Grid>
						<Grid size={12}>
							<TextField
								label="Medical alerts / allergies"
								value={medicalAlerts}
								onChange={(e) => setMedicalAlerts(e.target.value)}
								fullWidth
								multiline
								rows={2}
							/>
						</Grid>
						<Grid size={6}>
							<TextField
								label="Emergency contact name"
								value={emergencyContactName}
								onChange={(e) => setEmergencyContactName(e.target.value)}
								fullWidth
							/>
						</Grid>
						<Grid size={6}>
							<TextField
								label="Emergency contact phone"
								value={emergencyContactPhone}
								onChange={(e) => setEmergencyContactPhone(e.target.value)}
								fullWidth
							/>
						</Grid>
					</Grid>

					<CustomFieldsFormSection entityType="STUDENT" values={customFields} onChange={setCustomFields} />
				</Stack>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Cancel</Button>
				<Button type="submit" variant="contained" disabled={submitting || !firstName}>
					Save
				</Button>
			</DialogActions>
		</Dialog>
	);
}

export function StudentDetailPage() {
	const { studentId } = useParams<{ studentId: string }>();
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const recordsTabs = useAvailableRecordsTabs();
	const [student, setStudent] = useState<StudentResponse | null>(null);
	const [person, setPerson] = useState<PersonResponse | null>(null);
	const [enrollments, setEnrollments] = useState<StudentEnrollmentResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [enrollDialogOpen, setEnrollDialogOpen] = useState(false);
	const [editDialogOpen, setEditDialogOpen] = useState(false);
	const [uploadingPhoto, setUploadingPhoto] = useState(false);
	const [activeSuspension, setActiveSuspension] = useState<StudentSuspensionResponse | null>(null);

	async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file || !person) return;
		setUploadingPhoto(true);
		try {
			const asset = await uploadAsset(file);
			const updated = await updatePersonPhoto(person.id, asset.url);
			setPerson(updated);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to upload photo");
		} finally {
			setUploadingPhoto(false);
		}
	}

	function refresh() {
		if (!studentId) return;
		getStudent(Number(studentId))
			.then((studentResponse) => {
				setStudent(studentResponse);
				return getPerson(studentResponse.personId);
			})
			.then((personResponse) => {
				if (!personResponse) return;
				setPerson(personResponse);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load student"));
		listStudentEnrollments(Number(studentId)).then(setEnrollments).catch(() => {});
	}

	useEffect(refresh, [studentId]);

	// `?records=<tab>` makes the Records drawer linkable: present means open, its value picks the tab.
	const recordsParam = searchParams.get("records");
	const recordsOpen = recordsTabs.length > 0 && recordsParam !== null;
	const recordsTab: RecordsTab = isRecordsTab(recordsParam) && recordsTabs.includes(recordsParam) ? recordsParam : recordsTabs[0];

	// Opening pushes one history entry (so Back closes the drawer); switching tabs and closing replace
	// it, so neither leaves extra entries that would reopen the drawer on Back/Forward.
	function openRecords(tab: RecordsTab) {
		setSearchParams((prev) => {
			const next = new URLSearchParams(prev);
			next.set("records", tab);
			return next;
		});
	}

	function switchRecordsTab(tab: RecordsTab) {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				next.set("records", tab);
				return next;
			},
			{ replace: true },
		);
	}

	function closeRecords() {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				next.delete("records");
				return next;
			},
			{ replace: true },
		);
	}

	if (error) {
		return <Alert severity="error">{error}</Alert>;
	}

	if (!student) {
		return (
			<Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
				<CircularProgress />
			</Box>
		);
	}

	const currentEnrollment = enrollments.find((enrollment) => enrollment.current) ?? null;
	const enrolledText = currentEnrollment
		? `Enrolled — roll number ${currentEnrollment.rollNumber ?? "—"}, since ${currentEnrollment.enrolledDate}`
		: "";
	// Student.status moves ADMITTED -> ACTIVE on enrolment (and can be set ACTIVE directly), so
	// status is the source of truth for "active"; the enrolment detail is only extra tooltip text.
	const activeText = enrolledText || "Active";

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
				<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
					<Tooltip title="Back to students">
						<IconButton onClick={() => navigate("/students")} aria-label="Back to students" sx={{ ml: -1 }}>
							<ArrowBackIcon />
						</IconButton>
					</Tooltip>
					<Typography variant="h4" component="h1">
						{person ? `${person.firstName} ${person.lastName}` : `Student #${student.id}`}
					</Typography>
					{student.status === "ACTIVE" ? (
						<Tooltip title={activeText}>
							<Box component="span" role="img" aria-label={activeText} tabIndex={0} sx={{ display: "inline-flex" }}>
								<CheckCircleIcon color="success" />
							</Box>
						</Tooltip>
					) : (
						student.status === "ADMITTED" && (
							<Tooltip title="Admitted — not enrolled yet">
								<Box component="span" role="img" aria-label="Admitted — not enrolled yet" tabIndex={0} sx={{ display: "inline-flex" }}>
									<HourglassEmptyIcon color="warning" />
								</Box>
							</Tooltip>
						)
					)}
					<Chip size="small" label={student.status} />
					{activeSuspension && <Chip size="small" color="warning" label={suspensionLabel(activeSuspension.kind)} />}
				</Stack>
				<Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
					{recordsTabs.length > 0 && (
						<Button size="small" variant="outlined" startIcon={<FolderOpenOutlinedIcon />} onClick={() => openRecords(recordsTabs[0])}>
							Records
						</Button>
					)}
					{student.status === "ADMITTED" && (
						<Can anyOf={["STUDENT_ENROLLMENT_MANAGE"]}>
							<Button size="small" variant="contained" onClick={() => setEnrollDialogOpen(true)}>
								Enrol student
							</Button>
						</Can>
					)}
				</Stack>
			</Box>

			<EnrollDialog
				open={enrollDialogOpen}
				onClose={() => setEnrollDialogOpen(false)}
				studentId={student.id}
				onEnrolled={() => {
					setEnrollDialogOpen(false);
					refresh();
				}}
			/>

			{person && (
				<EditStudentDialog
					open={editDialogOpen}
					onClose={() => setEditDialogOpen(false)}
					student={student}
					person={person}
					onSaved={() => {
						setEditDialogOpen(false);
						refresh();
					}}
				/>
			)}

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
						<Typography variant="subtitle1">Person details</Typography>
						<Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
							<AssetAvatar url={person?.photoUrl} sx={{ width: 40, height: 40 }} />
							<Can anyOf={["STUDENT_MANAGE"]}>
								<Button component="label" size="small" disabled={uploadingPhoto}>
									{uploadingPhoto ? "Uploading..." : "Upload photo"}
									<input type="file" hidden accept="image/png,image/jpeg" onChange={handlePhotoChange} />
								</Button>
								{person && (
									<Button size="small" variant="outlined" onClick={() => setEditDialogOpen(true)}>
										Edit
									</Button>
								)}
							</Can>
						</Box>
					</Box>
					<Grid container spacing={2}>
						<Grid size={4}>
							<Field label="Date of birth" value={person?.dateOfBirth} />
						</Grid>
						<Grid size={4}>
							<Field label="Gender" value={person?.gender} />
						</Grid>
						<Grid size={4}>
							<Field label="Phone" value={person?.phone} />
						</Grid>
						<Grid size={4}>
							<Field label="Email" value={person?.email} />
						</Grid>
						<Grid size={12}>
							<Field label="Home address" value={person?.address} />
						</Grid>
					</Grid>

					<Divider />
					<Typography variant="subtitle1">Admission details</Typography>
					<Grid container spacing={2}>
						<Grid size={4}>
							<Field label="Student ID" value={student.studentId} />
						</Grid>
						<Grid size={4}>
							<Field label="Admission number" value={student.admissionNumber} />
						</Grid>
						<Grid size={4}>
							<Field label="Admission date" value={student.admissionDate} />
						</Grid>
						<Grid size={4}>
							<Field label="Previous school" value={student.previousSchool} />
						</Grid>
						<Grid size={4}>
							<Field label="Blood group" value={student.bloodGroup} />
						</Grid>
						<Grid size={4}>
							<Field label="Category" value={student.category} />
						</Grid>
						<Grid size={4}>
							<Field label="Nationality" value={student.nationality} />
						</Grid>
						<Grid size={12}>
							<Field label="Remarks" value={student.remarks} />
						</Grid>
						<Grid size={12}>
							<Field label="Medical alerts / allergies" value={student.medicalAlerts} />
						</Grid>
						<Grid size={4}>
							<Field label="Emergency contact name" value={student.emergencyContactName} />
						</Grid>
						<Grid size={4}>
							<Field label="Emergency contact phone" value={student.emergencyContactPhone} />
						</Grid>
						<CustomFieldsDisplay entityType="STUDENT" values={student.customFields} />
					</Grid>
				</Stack>
			</Paper>

			{currentEnrollment && (
				<ModuleEnabled module="FEES">
					<Can anyOf={["FEE_VIEW"]}>
						<AdmissionFeeCard
							enrollment={currentEnrollment}
							studentName={person ? [person.firstName, person.lastName].filter(Boolean).join(" ") : undefined}
						/>
					</Can>
				</ModuleEnabled>
			)}

			{currentEnrollment && (
				<ModuleEnabled module="ATTENDANCE">
					<StudentAttendanceSummaryPanel enrollmentId={currentEnrollment.id} />
				</ModuleEnabled>
			)}


			{student.status === "ACTIVE" || activeSuspension ? (
				<StudentSuspensionPanel studentId={student.id} canRecord={student.status === "ACTIVE" && !!currentEnrollment} onActiveChange={setActiveSuspension} />
			) : null}

			<StudentGuardiansPanel studentId={student.id} />

			<ModuleEnabled module="LIBRARY">
				<BorrowerLoanHistoryPanel personId={student.personId} />
			</ModuleEnabled>

			<ModuleEnabled module="HOSTEL">
				<Can anyOf={["HOSTEL_VIEW"]}>
					<StudentHostelCard
						studentId={student.id}
						enrollment={currentEnrollment}
						studentName={person ? [person.firstName, person.lastName].filter(Boolean).join(" ") : undefined}
					/>
				</Can>
			</ModuleEnabled>

			<StudentRecordsDrawer
				open={recordsOpen}
				tab={recordsTab}
				tabs={recordsTabs}
				onTabChange={switchRecordsTab}
				onClose={closeRecords}
				studentId={student.id}
				enrollments={enrollments}
			/>
		</Stack>
	);
}
