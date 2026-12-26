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
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import {
	cancelAnnouncement,
	createAnnouncement,
	listAnnouncements,
	previewAudience,
	publishAnnouncement,
	type AnnouncementResponse,
} from "../../api/announcements";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { getCalendarDays, type CalendarNonWorkingDay } from "../../api/calendar";
import { type CampusResponse, listCampuses } from "../../api/campuses";
import { ApiError } from "../../api/client";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { listSections, type SectionResponse } from "../../api/sections";
import { listStaffProfiles, type StaffProfileResponse } from "../../api/staffProfiles";
import { listStudents, type StudentResponse } from "../../api/students";
import { type PersonResponse, listPersons } from "../../api/persons";
import { formatCalendarDate } from "../../components/LeaveDaysHint";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { useCampusAndYearFiltered } from "../../layout/scopedSchoolClasses";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";

const AUDIENCE_TYPES = ["ORG", "CAMPUS", "CLASS", "SECTION", "INDIVIDUAL", "STAFF", "STAFF_MEMBER", "SELECTED_GROUP"];

export function AnnouncementsPanel() {
	const [drafts, setDrafts] = useState<AnnouncementResponse[]>([]);
	const [published, setPublished] = useState<AnnouncementResponse[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const canCreate = useCan("ANNOUNCEMENT_CREATE");
	const canPublish = useCan("ANNOUNCEMENT_PUBLISH");
	const canCancel = useCan("ANNOUNCEMENT_CANCEL");

	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [audienceType, setAudienceType] = useState("ORG");
	const [campusId, setCampusId] = useState("");
	const [classId, setClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [studentId, setStudentId] = useState("");
	const [staffProfileId, setStaffProfileId] = useState("");
	const [selectedPersonIds, setSelectedPersonIds] = useState<number[]>([]);
	const [scheduleForLater, setScheduleForLater] = useState(false);
	const [scheduledAt, setScheduledAt] = useState("");
	const [sendOnNonWorkingDays, setSendOnNonWorkingDays] = useState(false);
	const [scheduledDayOff, setScheduledDayOff] = useState<CalendarNonWorkingDay | null>(null);

	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [classes, setClasses] = useState<SchoolClassResponse[]>([]);
	const classLabel = useSchoolClassLabel();
	const selectedCampusId = useSelectedCampusId();
	const selectedYearId = useSelectedAcademicYearId();
	const campusClasses = useCampusAndYearFiltered(classes);
	const [sections, setSections] = useState<SectionResponse[]>([]);
	const [students, setStudents] = useState<StudentResponse[]>([]);
	const [persons, setPersons] = useState<PersonResponse[]>([]);
	const [staffProfiles, setStaffProfiles] = useState<StaffProfileResponse[]>([]);

	const [audiencePreview, setAudiencePreview] = useState<{ audienceSize: number; notifiableCount: number } | null>(null);
	const [previewing, setPreviewing] = useState(false);

	function refresh() {
		listAnnouncements("DRAFT")
			.then(setDrafts)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load drafts"));
		listAnnouncements("PUBLISHED")
			.then(setPublished)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load published feed"));
	}

	useEffect(refresh, []);

	// A scheduled announcement on a holiday / weekly off is held until the next working day
	// (server-side) - tell the author when their chosen day is one, and offer the override.
	useEffect(() => {
		const day = scheduleForLater && scheduledAt ? scheduledAt.slice(0, 10) : "";
		if (!day) {
			setScheduledDayOff(null);
			return;
		}
		let cancelled = false;
		getCalendarDays(day, day, audienceType === "CAMPUS" && campusId ? Number(campusId) : null)
			.then((response) => {
				if (!cancelled) setScheduledDayOff(response.nonWorkingDays[0] ?? null);
			})
			.catch(() => {
				if (!cancelled) setScheduledDayOff(null);
			});
		return () => {
			cancelled = true;
		};
	}, [scheduleForLater, scheduledAt, audienceType, campusId]);

	useEffect(() => {
		listCampuses().then(setCampuses).catch(() => {});
		listSchoolClasses().then(setClasses).catch(() => {});
		listStudents().then(setStudents).catch(() => {});
		listPersons().then(setPersons).catch(() => {});
		listStaffProfiles().then(setStaffProfiles).catch(() => {});
	}, []);

	// A class picked under another campus is dropped when the campus changes (which also clears its section).
	useEffect(() => {
		if (classId && !campusClasses.some((c) => String(c.id) === String(classId))) setClassId("");
	}, [campusClasses, classId]);

	useEffect(() => {
		setSectionId("");
		if (!classId) {
			setSections([]);
			return;
		}
		listSections(Number(classId)).then(setSections).catch(() => {});
	}, [classId]);

	useEffect(() => {
		setAudiencePreview(null);
	}, [audienceType, campusId, classId, sectionId, studentId, staffProfileId, selectedPersonIds]);

	function studentLabel(student: StudentResponse): string {
		const person = persons.find((p) => p.id === student.personId);
		return person ? `${person.firstName} ${person.lastName} (${student.admissionNumber})` : student.admissionNumber;
	}

	function staffLabel(staffProfile: StaffProfileResponse): string {
		const person = persons.find((p) => p.id === staffProfile.personId);
		return person ? `${person.firstName} ${person.lastName} (${staffProfile.employeeCode})` : staffProfile.employeeCode;
	}

	function personLabel(person: PersonResponse): string {
		return `${person.firstName} ${person.lastName}`;
	}

	function toggleSelectedPerson(personId: number) {
		setSelectedPersonIds((current) =>
			current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId],
		);
	}

	function resetForm() {
		setTitle("");
		setBody("");
		setAudienceType("ORG");
		setCampusId("");
		setClassId("");
		setSectionId("");
		setStudentId("");
		setStaffProfileId("");
		setSelectedPersonIds([]);
		setAudiencePreview(null);
		setScheduleForLater(false);
		setScheduledAt("");
		setSendOnNonWorkingDays(false);
	}

	function audienceRefId(): number | null {
		if (audienceType === "CLASS") return classId ? Number(classId) : null;
		if (audienceType === "SECTION") return sectionId ? Number(sectionId) : null;
		if (audienceType === "INDIVIDUAL") return studentId ? Number(studentId) : null;
		if (audienceType === "STAFF_MEMBER") return staffProfileId ? Number(staffProfileId) : null;
		return null;
	}

	async function handlePreview() {
		setPreviewing(true);
		setError(null);
		try {
			const result = await previewAudience({
				audienceType,
				campusId: audienceType === "CAMPUS" ? Number(campusId) : null,
				audienceRefId: audienceRefId(),
				audienceMemberPersonIds: audienceType === "SELECTED_GROUP" ? selectedPersonIds : null,
			});
			setAudiencePreview(result);
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to preview audience");
		} finally {
			setPreviewing(false);
		}
	}

	async function handleCreate(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		try {
			await createAnnouncement({
				title,
				body,
				audienceType,
				campusId: audienceType === "CAMPUS" ? Number(campusId) : null,
				audienceRefId: audienceRefId(),
				audienceMemberPersonIds: audienceType === "SELECTED_GROUP" ? selectedPersonIds : null,
				scheduledAt: scheduleForLater && scheduledAt ? new Date(scheduledAt).toISOString() : null,
				sendOnNonWorkingDays: scheduleForLater && sendOnNonWorkingDays,
			});
			resetForm();
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to create announcement");
		} finally {
			setSubmitting(false);
		}
	}

	async function handlePublish(id: number) {
		try {
			await publishAnnouncement(id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to publish announcement");
		}
	}

	async function handleCancel(id: number) {
		try {
			await cancelAnnouncement(id);
			refresh();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to cancel announcement");
		}
	}

	return (
		<Stack spacing={3}>
			<Can anyOf={["ANNOUNCEMENT_CREATE"]}>
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2} component="form" onSubmit={handleCreate}>
						<Typography variant="h6">Compose announcement</Typography>
						{error && <Alert severity="error">{error}</Alert>}
						<TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required fullWidth />
						<TextField label="Body" value={body} onChange={(e) => setBody(e.target.value)} required multiline rows={3} fullWidth />
						<TextField select label="Audience" value={audienceType} onChange={(e) => setAudienceType(e.target.value)} sx={{ maxWidth: 240 }}>
							{AUDIENCE_TYPES.map((type) => (
								<MenuItem key={type} value={type}>
									{type}
								</MenuItem>
							))}
						</TextField>

						{audienceType === "CAMPUS" && (
							<TextField select label="Campus" value={campusId} onChange={(e) => setCampusId(e.target.value)} required sx={{ maxWidth: 300 }}>
								{campuses.map((campus) => (
									<MenuItem key={campus.id} value={campus.id}>
										{campus.name}
									</MenuItem>
								))}
							</TextField>
						)}

						{(audienceType === "CLASS" || audienceType === "SECTION") && (
							<TextField select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)} required sx={{ maxWidth: 300 }}>
								{campusClasses.map((schoolClass) => (
									<MenuItem key={schoolClass.id} value={schoolClass.id}>
										{classLabel(schoolClass)}
									</MenuItem>
								))}
							</TextField>
						)}
						{(audienceType === "CLASS" || audienceType === "SECTION") && (selectedCampusId !== null || selectedYearId !== null) && classes.length > 0 && campusClasses.length === 0 && (
							<Alert severity="info">No classes in the selected campus and academic year.</Alert>
						)}

						{audienceType === "SECTION" && (
							<TextField
								select
								label="Section"
								value={sectionId}
								onChange={(e) => setSectionId(e.target.value)}
								required
								disabled={!classId}
								sx={{ maxWidth: 300 }}
							>
								{sections.map((section) => (
									<MenuItem key={section.id} value={section.id}>
										{section.name}
									</MenuItem>
								))}
							</TextField>
						)}

						{audienceType === "INDIVIDUAL" && (
							<TextField select label="Student" value={studentId} onChange={(e) => setStudentId(e.target.value)} required sx={{ maxWidth: 300 }}>
								{students.map((student) => (
									<MenuItem key={student.id} value={student.id}>
										{studentLabel(student)}
									</MenuItem>
								))}
							</TextField>
						)}

						{audienceType === "STAFF_MEMBER" && (
							<TextField
								select
								label="Staff member"
								value={staffProfileId}
								onChange={(e) => setStaffProfileId(e.target.value)}
								required
								sx={{ maxWidth: 300 }}
							>
								{staffProfiles.map((staffProfile) => (
									<MenuItem key={staffProfile.id} value={staffProfile.id}>
										{staffLabel(staffProfile)}
									</MenuItem>
								))}
							</TextField>
						)}

						{audienceType === "SELECTED_GROUP" && (
							<Box>
								<Typography variant="body2" sx={{ mb: 1 }}>
									Select recipients
								</Typography>
								<Stack sx={{ maxHeight: 240, overflowY: "auto" }}>
									{persons.map((person) => (
										<FormControlLabel
											key={person.id}
											control={
												<Checkbox checked={selectedPersonIds.includes(person.id)} onChange={() => toggleSelectedPerson(person.id)} />
											}
											label={personLabel(person)}
										/>
									))}
								</Stack>
							</Box>
						)}

						<Box>
							<FormControlLabel
								control={<Checkbox checked={scheduleForLater} onChange={(e) => setScheduleForLater(e.target.checked)} />}
								label="Schedule for later instead of publishing manually"
							/>
							{scheduleForLater && (
								<TextField
									type="datetime-local"
									label="Publish at"
									value={scheduledAt}
									onChange={(e) => setScheduledAt(e.target.value)}
									required
									slotProps={{ inputLabel: { shrink: true } }}
									sx={{ maxWidth: 260, display: "block" }}
								/>
							)}
							{scheduleForLater && scheduledDayOff && (
								<Alert severity="info" sx={{ mt: 1 }}>
									{formatCalendarDate(scheduledDayOff.date)} is {scheduledDayOff.kind === "HOLIDAY" ? `a holiday (${scheduledDayOff.label})` : "a weekly off"}.
									Unless you tick the box below, this will be held until the next working day.
									<FormControlLabel
										sx={{ display: "block" }}
										control={<Checkbox checked={sendOnNonWorkingDays} onChange={(e) => setSendOnNonWorkingDays(e.target.checked)} />}
										label="Send on that day anyway"
									/>
								</Alert>
							)}
						</Box>

						<Box>
							<Button variant="outlined" disabled={previewing} onClick={handlePreview}>
								Preview audience
							</Button>
							{audiencePreview && (
								<Chip
									sx={{ ml: 2 }}
									label={
										audiencePreview.notifiableCount === audiencePreview.audienceSize
											? `Will reach ${audiencePreview.notifiableCount} people`
											: `Will reach ${audiencePreview.notifiableCount} of ${audiencePreview.audienceSize} people (rest have notifications off)`
									}
								/>
							)}
						</Box>

						<Box>
							<Button type="submit" variant="contained" disabled={submitting}>
								Save as draft
							</Button>
						</Box>
					</Stack>
				</Paper>
			</Can>

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Typography variant="h6">Drafts</Typography>
					{/* The compose form (hidden without ANNOUNCEMENT_CREATE) is where errors normally show. */}
					{error && !canCreate && <Alert severity="error">{error}</Alert>}
					{drafts.length === 0 && <Alert severity="info">No drafts.</Alert>}
					{drafts.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Title</TableCell>
										<TableCell>Audience</TableCell>
										<TableCell>Scheduled</TableCell>
										{(canPublish || canCancel) && <TableCell />}
									</TableRow>
								</TableHead>
								<TableBody>
									{drafts.map((announcement) => (
										<TableRow key={announcement.id}>
											<TableCell>{announcement.title}</TableCell>
											<TableCell>{announcement.audienceType}</TableCell>
											<TableCell>
												{announcement.scheduledAt ? new Date(announcement.scheduledAt).toLocaleString() : "—"}
												{announcement.scheduledAt && announcement.sendOnNonWorkingDays && (
													<Chip size="small" variant="outlined" label="Sends even on a day off" sx={{ ml: 1 }} />
												)}
											</TableCell>
											{(canPublish || canCancel) && (
												<TableCell>
													<Can anyOf={["ANNOUNCEMENT_PUBLISH"]}>
														<Button size="small" onClick={() => handlePublish(announcement.id)}>
															Publish
														</Button>
													</Can>
													<Can anyOf={["ANNOUNCEMENT_CANCEL"]}>
														<Button size="small" color="error" onClick={() => handleCancel(announcement.id)}>
															Cancel
														</Button>
													</Can>
												</TableCell>
											)}
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>

			<Paper sx={{ p: 3 }}>
				<Stack spacing={2}>
					<Typography variant="h6">Published feed</Typography>
					{published.length === 0 && <Alert severity="info">No published announcements yet.</Alert>}
					{published.length > 0 && (
						<TableContainer>
							<Table size="small">
								<TableHead>
									<TableRow>
										<TableCell>Title</TableCell>
										<TableCell>Audience</TableCell>
										<TableCell>Published</TableCell>
										<TableCell>Status</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{published.map((announcement) => (
										<TableRow key={announcement.id}>
											<TableCell>{announcement.title}</TableCell>
											<TableCell>{announcement.audienceType}</TableCell>
											<TableCell>{announcement.publishedAt ? new Date(announcement.publishedAt).toLocaleString() : "—"}</TableCell>
											<TableCell>
												<Chip label={announcement.status} size="small" />
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</TableContainer>
					)}
				</Stack>
			</Paper>
		</Stack>
	);
}
