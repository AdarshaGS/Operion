import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import ListItemIcon from "@mui/material/ListItemIcon";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import AddIcon from "@mui/icons-material/Add";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import UpgradeIcon from "@mui/icons-material/Upgrade";
import WorkspacePremiumIcon from "@mui/icons-material/WorkspacePremium";
import { useAuth } from "../../auth/AuthContext";
import { useCan } from "../../auth/useCan";
import { AdmissionsPage } from "../admissions/AdmissionsPage";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { useCampusAndYearFiltered } from "../../layout/scopedSchoolClasses";
import { useSelectedCampusId } from "../../layout/selectedCampus";
import { matchesStudent } from "../../utils/studentSearch";
import { useOptimisticSearch } from "../../utils/useOptimisticSearch";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";
import { listSections, type SectionResponse } from "../../api/sections";
import { searchStudents, type StudentListRowResponse } from "../../api/students";
import { TransferRequestsInboxPanel } from "./TransferRequestsInboxPanel";

const PAGE_SIZE = 20;
const STUDENT_STATUSES = ["ADMITTED", "ACTIVE", "TRANSFERRED_OUT", "GRADUATED", "WITHDRAWN", "ALUMNI"];

/** Students page: the student list plus an Admissions tab (formerly its own sidebar item).
 * The tab is kept in the URL as ?tab=admissions so refresh/back keep it. It needs the same
 * permission the old Admissions nav item did (STUDENT_VIEW); the module gate is the same
 * STUDENTS route module already applied to /students. */
export function StudentListPage() {
	const { hasAnyPermission } = useAuth();
	const [searchParams, setSearchParams] = useSearchParams();
	const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
	const canSeeAdmissions = hasAnyPermission(["STUDENT_VIEW"]);
	const tab = canSeeAdmissions && searchParams.get("tab") === "admissions" ? "admissions" : "students";

	function selectTab(next: string) {
		setSearchParams(next === "admissions" ? { tab: "admissions" } : {}, { replace: true });
	}

	return (
		<Stack spacing={2}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
				{canSeeAdmissions && (
					<Tabs value={tab} onChange={(_, v: string) => selectTab(v)} aria-label="Students sections">
						<Tab value="students" label="Students" />
						<Tab value="admissions" label="Admissions" />
					</Tabs>
				)}
				{/* The open tab puts its search, filter and actions here, so they share the tabs' row. */}
				<Box ref={setToolbarSlot} sx={{ ml: "auto" }} />
			</Box>
			{tab === "admissions" ? <AdmissionsPage toolbarSlot={toolbarSlot} /> : <StudentsListPanel toolbarSlot={toolbarSlot} />}
		</Stack>
	);
}

function StudentsListPanel({ toolbarSlot }: { toolbarSlot: HTMLElement | null }) {
	const navigate = useNavigate();
	const classLabel = useSchoolClassLabel();
	const canAdmit = useCan("STUDENT_MANAGE");
	const canSeeCertificates = useCan("CERTIFICATE_VIEW", "CERTIFICATE_REQUEST", "CERTIFICATE_APPROVE", "CERTIFICATE_ISSUE");
	const canPromote = useCan("STUDENT_ENROLLMENT_MANAGE");
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [page, setPage] = useState(0);

	const [search, setSearch] = useState("");
	const [status, setStatus] = useState("");
	const [schoolClassId, setSchoolClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [admissionDateFrom, setAdmissionDateFrom] = useState("");
	const [admissionDateTo, setAdmissionDateTo] = useState("");

	const [schoolClasses, setSchoolClasses] = useState<SchoolClassResponse[]>([]);
	// The Class filter offers only the campus and academic year picked in the top bar; row labels still resolve from the full list.
	const campusClasses = useCampusAndYearFiltered(schoolClasses);
	const campusId = useSelectedCampusId();
	const [sections, setSections] = useState<SectionResponse[]>([]);

	/** The row's own class name is empty for template-built classes, so label it from the loaded class list. */
	function classAndSection(student: StudentListRowResponse): string {
		const schoolClass = schoolClasses.find((c) => c.id === student.schoolClassId);
		const className = schoolClass ? classLabel(schoolClass) : student.schoolClassDisplayName;
		if (!className && !student.sectionName) return "—";
		return [className ?? "—", student.sectionName].filter(Boolean).join(" / ");
	}

	useEffect(() => {
		listSchoolClasses().then(setSchoolClasses).catch(() => {});
	}, []);

	// Switching campus or year drops a class filter that belongs to another campus/year.
	useEffect(() => {
		if (schoolClassId && schoolClasses.length > 0 && !campusClasses.some((c) => String(c.id) === schoolClassId)) {
			setSchoolClassId("");
			setPage(0);
		}
	}, [campusClasses, schoolClasses, schoolClassId]);

	useEffect(() => {
		setSectionId("");
		setSections([]);
		if (!schoolClassId) return;
		listSections(Number(schoolClassId)).then(setSections).catch(() => {});
	}, [schoolClassId]);

	const { rows, total, settled, pending, error, retry } = useOptimisticSearch<StudentListRowResponse>({
		query: search,
		scope: JSON.stringify([status, schoolClassId, sectionId, campusId, admissionDateFrom, admissionDateTo]),
		page,
		pageSize: PAGE_SIZE,
		load: (query, pageToLoad) =>
			searchStudents({
				search: query || null,
				status: status || null,
				schoolClassId: schoolClassId ? Number(schoolClassId) : null,
				sectionId: sectionId ? Number(sectionId) : null,
				campusId,
				admissionDateFrom: admissionDateFrom || null,
				admissionDateTo: admissionDateTo || null,
				page: pageToLoad,
				size: PAGE_SIZE,
			}),
		matches: matchesStudent,
		errorMessage: "Failed to load students",
	});

	// Changing the top-bar campus starts again from the first page of that campus's students.
	useEffect(() => {
		setPage(0);
	}, [campusId]);

	function resetPageAnd<T>(setter: (value: T) => void) {
		return (value: T) => {
			setter(value);
			setPage(0);
		};
	}

	const hasFilters = search !== "" || status !== "" || schoolClassId !== "" || admissionDateFrom !== "" || admissionDateTo !== "";

	const selectedClass = schoolClasses.find((c) => String(c.id) === schoolClassId);
	const selectedSection = sections.find((sec) => String(sec.id) === sectionId);
	const activeFilters: ActiveFilter[] = [
		...(schoolClassId ? [{ key: "class", label: `Class: ${selectedClass ? classLabel(selectedClass) : schoolClassId}`, onDelete: () => resetPageAnd(setSchoolClassId)("") }] : []),
		...(sectionId ? [{ key: "section", label: `Section: ${selectedSection?.name ?? sectionId}`, onDelete: () => resetPageAnd(setSectionId)("") }] : []),
		...(status ? [{ key: "status", label: `Status: ${status.replaceAll("_", " ")}`, onDelete: () => resetPageAnd(setStatus)("") }] : []),
		...(admissionDateFrom ? [{ key: "from", label: `Admitted from: ${admissionDateFrom}`, onDelete: () => resetPageAnd(setAdmissionDateFrom)("") }] : []),
		...(admissionDateTo ? [{ key: "to", label: `Admitted to: ${admissionDateTo}`, onDelete: () => resetPageAnd(setAdmissionDateTo)("") }] : []),
	];

	function clearFilters() {
		setSearch("");
		setStatus("");
		setSchoolClassId("");
		setAdmissionDateFrom("");
		setAdmissionDateTo("");
		setPage(0);
	}

	return (
		<Stack spacing={2}>
			{error && (
				<Alert severity="error" action={<Button color="inherit" size="small" onClick={retry}>Retry</Button>}>
					{error}
				</Alert>
			)}

			{toolbarSlot &&
				createPortal(
					<>
						<CompactFilterBar
							iconOnly
							searchValue={search}
							onSearchChange={resetPageAnd(setSearch)}
							searchLabel="Search students"
							searchPlaceholder="Name or admission number"
							activeFilters={activeFilters}
							onClearAll={clearFilters}
							endSlot={
								(canAdmit || canSeeCertificates || canPromote) && (
									<IconButton aria-label="Student actions" aria-haspopup="menu" aria-expanded={menuAnchor !== null} onClick={(e) => setMenuAnchor(e.currentTarget)}>
										<MoreVertIcon />
									</IconButton>
								)
							}
						>
							<TextField
								select
								label="Class"
								size="small"
								value={schoolClassId}
								onChange={(e) => resetPageAnd(setSchoolClassId)(e.target.value)}
							>
								<MenuItem value="">All</MenuItem>
								{campusClasses.map((schoolClass) => (
									<MenuItem key={schoolClass.id} value={String(schoolClass.id)}>
										{classLabel(schoolClass)}
									</MenuItem>
								))}
							</TextField>
							<TextField
								select
								label="Section"
								size="small"
								value={sectionId}
								onChange={(e) => resetPageAnd(setSectionId)(e.target.value)}
								disabled={!schoolClassId}
							>
								<MenuItem value="">All</MenuItem>
								{sections.map((section) => (
									<MenuItem key={section.id} value={String(section.id)}>
										{section.name}
									</MenuItem>
								))}
							</TextField>
							<TextField
								select
								label="Status"
								size="small"
								value={status}
								onChange={(e) => resetPageAnd(setStatus)(e.target.value)}
							>
								<MenuItem value="">All</MenuItem>
								{STUDENT_STATUSES.map((s) => (
									<MenuItem key={s} value={s}>
										{s.replaceAll("_", " ")}
									</MenuItem>
								))}
							</TextField>
							<TextField
								label="Admitted from"
								type="date"
								size="small"
								value={admissionDateFrom}
								onChange={(e) => resetPageAnd(setAdmissionDateFrom)(e.target.value)}
								slotProps={{ inputLabel: { shrink: true } }}
							/>
							<TextField
								label="Admitted to"
								type="date"
								size="small"
								value={admissionDateTo}
								onChange={(e) => resetPageAnd(setAdmissionDateTo)(e.target.value)}
								slotProps={{ inputLabel: { shrink: true } }}
							/>
						</CompactFilterBar>

						<Menu
							anchorEl={menuAnchor}
							open={menuAnchor !== null}
							onClose={() => setMenuAnchor(null)}
							anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
							transformOrigin={{ vertical: "top", horizontal: "right" }}
						>
							{canAdmit && (
								<MenuItem onClick={() => navigate("/students/new")}>
									<ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
									Admit student
								</MenuItem>
							)}
							{canSeeCertificates && (
								<MenuItem onClick={() => navigate("/students/certificates")}>
									<ListItemIcon><WorkspacePremiumIcon fontSize="small" /></ListItemIcon>
									Certificates
								</MenuItem>
							)}
							{canPromote && (
								<MenuItem onClick={() => navigate("/students/promotion")}>
									<ListItemIcon><UpgradeIcon fontSize="small" /></ListItemIcon>
									Year-end promotion
								</MenuItem>
							)}
						</Menu>
					</>,
					toolbarSlot,
				)}

			{/* Always takes its 4px, so the table does not jump as searches start and finish. */}
			<Box sx={{ height: 4 }}>{pending && <LinearProgress aria-label="Loading students" />}</Box>

			{settled && rows.length === 0 && (
				<Alert severity="info">{hasFilters ? "No students match these filters." : "No students admitted yet."}</Alert>
			)}

			{rows.length > 0 && (
				<TableContainer component={Paper}>
					<Table>
						<TableHead>
							<TableRow>
								<TableCell>Admission #</TableCell>
								<TableCell>Name</TableCell>
								<TableCell>Class &amp; section</TableCell>
								<TableCell>Guardian contact</TableCell>
								<TableCell>Admission date</TableCell>
								<TableCell>Status</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{rows.map((student) => (
								<TableRow key={student.id} hover sx={{ cursor: "pointer" }} onClick={() => navigate(`/students/${student.id}`)}>
									<TableCell>{student.admissionNumber}</TableCell>
									<TableCell>
										{student.firstName} {student.lastName ?? ""}
									</TableCell>
									<TableCell>
										{classAndSection(student)}
									</TableCell>
									<TableCell>
										{student.primaryGuardianName
											? `${student.primaryGuardianName}${student.primaryGuardianPhone ? ` (${student.primaryGuardianPhone})` : ""}`
											: "—"}
									</TableCell>
									<TableCell>{student.admissionDate}</TableCell>
									<TableCell>
										<Chip label={student.status} size="small" />
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
					{/* A single page of results needs no pager. */}
					{total !== null && total > PAGE_SIZE && (
						<TablePagination
							component="div"
							count={total}
							page={page}
							onPageChange={(_, newPage) => setPage(newPage)}
							rowsPerPage={PAGE_SIZE}
							rowsPerPageOptions={[PAGE_SIZE]}
						/>
					)}
				</TableContainer>
			)}

			<TransferRequestsInboxPanel />
		</Stack>
	);
}
