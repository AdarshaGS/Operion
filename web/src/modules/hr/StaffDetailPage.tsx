import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Grid from "@mui/material/Grid";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import Tab from "@mui/material/Tab";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import EditIcon from "@mui/icons-material/Edit";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { Can } from "../../auth/Can";
import { ModuleEnabled } from "../../auth/ModuleEnabled";
import { useAuth } from "../../auth/AuthContext";
import { MemberStatusChip } from "../../components/MemberStatusChip";
import { ViewField } from "../settings/ViewField";
import { StaffInviteDialog } from "../../components/StaffInviteDialog";
import { TeacherTimetablePanel } from "../academics/TeacherTimetablePanel";
import { TeacherUnavailabilityPanel } from "../academics/TeacherUnavailabilityPanel";
import { SalaryStructurePanel } from "../payroll/SalaryStructurePanel";
import { BorrowerLoanHistoryPanel } from "../library/BorrowerLoanHistoryPanel";
import { listAcademicYears, type AcademicYearResponse } from "../../api/academicYears";
import { DialogErrorAlert } from "../../components/DialogErrorAlert";
import { generateTemporaryPassword } from "../../auth/generateTemporaryPassword";
import { TemporaryPasswordField, TemporaryPasswordNotice } from "../../components/TemporaryPasswordField";
import { ApiError } from "../../api/client";
import { listCampuses, type CampusResponse } from "../../api/campuses";
import { listDepartments, type DepartmentResponse } from "../../api/departments";
import { listDesignations, type DesignationResponse } from "../../api/designations";
import {
	approveLeaveRequest,
	cancelLeaveRequest,
	listLeaveRequests,
	raiseLeaveRequest,
	rejectLeaveRequest,
	type LeaveRequestResponse,
} from "../../api/leaveRequests";
import { listLeaveTypes, type LeaveTypeResponse } from "../../api/leaveTypes";
import { LeaveDaysHint } from "../../components/LeaveDaysHint";
import { LeaveCoverPanel } from "./LeaveCoverPanel";
import { StaffLeaveBalanceCard } from "./StaffLeaveBalanceCard";
import { listMemberships, type MembershipResponse } from "../../api/memberships";
import { GENDER_OPTIONS, getPerson, updatePerson, type PersonResponse } from "../../api/persons";
import { listRoles, type RoleResponse } from "../../api/roles";
import {
	addStaffDocument,
	changeStaffStatus,
	getStaffBankDetails,
	getStaffProfile,
	giveStaffAccess,
	listStaffAssignments,
	listStaffDocuments,
	listStaffExits,
	listStaffProfiles,
	recordStaffExit,
	transferStaff,
	upsertStaffBankDetails,
	verifyStaffDocument,
	type StaffAssignmentResponse,
	type StaffBankDetailResponse,
	type StaffDocumentResponse,
	type StaffExitResponse,
	type StaffProfileResponse,
} from "../../api/staffProfiles";
import { type StaffInviteResponse } from "../../api/users";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";

/** ON_LEAVE is deliberately excluded - it's derived automatically by StaffLeaveStatusScheduler
 * from approved leave requests, never a manually-set target (see StaffProfileStatus's own doc). */
const STAFF_STATUSES = ["ACTIVE", "RESIGNED", "TERMINATED"];
const EXIT_TYPES = ["RESIGNATION", "TERMINATION", "RETIREMENT", "CONTRACT_END"];

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

const STAFF_TABS = ["overview", "leave", "documents", "bank", "history"] as const;
type StaffTab = (typeof STAFF_TABS)[number];

/** Plain text, no coloured chip - expiry state is spelled out in words. */
function documentExpiryText(expiryDate: string | null): string {
	if (!expiryDate) return "—";
	const daysUntil = (new Date(expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
	return daysUntil < 0 ? `Expired ${expiryDate}` : `Expires ${expiryDate}`;
}

/** Shows only the last 4 characters of an account number in view mode. */
function maskAccountNumber(value: string | null | undefined): string {
	if (!value) return "";
	return "•".repeat(Math.max(value.length - 4, 0)) + value.slice(-4);
}

/** Section title with the pencil-only edit control; editLabel null means no edit control. */
function SectionHeader({ title, editLabel, onEdit }: { title: string; editLabel: string | null; onEdit: () => void }) {
	return (
		<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
			<Typography variant="h6">{title}</Typography>
			{editLabel && (
				<Tooltip title="Edit">
					<IconButton size="small" aria-label={editLabel} onClick={onEdit}>
						<EditIcon fontSize="small" />
					</IconButton>
				</Tooltip>
			)}
		</Box>
	);
}

/** No GET-by-id exists for StaffProfile - resolving via list+find, same tradeoff documented
 * for BookDetailPage/RouteDetailPage/ItemDetailPage at this data scale. */
export function StaffDetailPage() {
	const { staffProfileId } = useParams<{ staffProfileId: string }>();
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [statusDialogOpen, setStatusDialogOpen] = useState(false);

	const [profile, setProfile] = useState<StaffProfileResponse | null>(null);
	const [person, setPerson] = useState<PersonResponse | null>(null);
	const [leaveTypes, setLeaveTypes] = useState<LeaveTypeResponse[]>([]);
	const [academicYears, setAcademicYears] = useState<AcademicYearResponse[]>([]);
	const [documents, setDocuments] = useState<StaffDocumentResponse[]>([]);
	const [leaveRequests, setLeaveRequests] = useState<LeaveRequestResponse[]>([]);
	const [coverOpenId, setCoverOpenId] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	// Errors from a save inside a dialog are shown in that dialog - the page-level alert sits behind its backdrop.
	const [dialogError, setDialogError] = useState<string | null>(null);

	const [statusValue, setStatusValue] = useState("ACTIVE");

	const { hasAnyPermission } = useAuth();
	const canViewPayroll = hasAnyPermission(["HR_PAYROLL_VIEW"]);
	// The invite endpoint needs both permissions (any-of <Can> cannot express "and").
	const canGiveAccess = hasAnyPermission(["HR_STAFF_MANAGE"]) && hasAnyPermission(["MEMBERSHIP_MANAGE"]);

	const [memberStatus, setMemberStatus] = useState<string | null>(null);
	const [roles, setRoles] = useState<RoleResponse[]>([]);
	const [campuses, setCampuses] = useState<CampusResponse[]>([]);
	const [departments, setDepartments] = useState<DepartmentResponse[]>([]);
	const [designations, setDesignations] = useState<DesignationResponse[]>([]);
	const [assignments, setAssignments] = useState<StaffAssignmentResponse[]>([]);
	const [exits, setExits] = useState<StaffExitResponse[]>([]);
	const [bankDetails, setBankDetails] = useState<StaffBankDetailResponse | null>(null);
	const [allStaffProfiles, setAllStaffProfiles] = useState<StaffProfileResponse[]>([]);
	const [grantDialogOpen, setGrantDialogOpen] = useState(false);
	const [grantRoleId, setGrantRoleId] = useState<number | "">("");
	const [grantCampusId, setGrantCampusId] = useState<number | "">("");
	const [grantSubmitting, setGrantSubmitting] = useState(false);
	const [grantPassword, setGrantPassword] = useState("");
	const [grantEmail, setGrantEmail] = useState("");
	const [grantPhone, setGrantPhone] = useState("");
	const [issuedPassword, setIssuedPassword] = useState<string | null>(null);
	const [grantMethod, setGrantMethod] = useState<"invite" | "password">("password");
	const [accessNotice, setAccessNotice] = useState<string | null>(null);
	const [issuedInvite, setIssuedInvite] = useState<StaffInviteResponse | null>(null);

	const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
	const [documentType, setDocumentType] = useState("");
	const [fileReference, setFileReference] = useState("");
	const [fileName, setFileName] = useState("");
	const [documentExpiryDate, setDocumentExpiryDate] = useState("");

	const [transferDialogOpen, setTransferDialogOpen] = useState(false);
	const [transferCampusId, setTransferCampusId] = useState<number | "">("");
	const [transferDepartmentId, setTransferDepartmentId] = useState<number | "">("");
	const [transferDesignationId, setTransferDesignationId] = useState<number | "">("");
	const [transferEffectiveDate, setTransferEffectiveDate] = useState(todayIso());

	const [exitDialogOpen, setExitDialogOpen] = useState(false);
	const [exitType, setExitType] = useState("RESIGNATION");
	const [exitDate, setExitDate] = useState(todayIso());
	const [exitReason, setExitReason] = useState("");

	const [bankAccountHolderName, setBankAccountHolderName] = useState("");
	const [bankAccountNumber, setBankAccountNumber] = useState("");
	const [bankName, setBankName] = useState("");
	const [bankBranchCode, setBankBranchCode] = useState("");
	const [taxIdentifier, setTaxIdentifier] = useState("");
	const [bankSubmitting, setBankSubmitting] = useState(false);
	const [bankEditing, setBankEditing] = useState(false);
	const [bankError, setBankError] = useState<string | null>(null);
	const [bankNotice, setBankNotice] = useState<string | null>(null);

	const [personEditing, setPersonEditing] = useState(false);
	const [personSubmitting, setPersonSubmitting] = useState(false);
	const [personError, setPersonError] = useState<string | null>(null);
	const [personNotice, setPersonNotice] = useState<string | null>(null);
	const [personForm, setPersonForm] = useState({ firstName: "", lastName: "", dateOfBirth: "", gender: "", email: "", phone: "", address: "" });


	const [requestDialogOpen, setRequestDialogOpen] = useState(false);
	const [requestLeaveTypeId, setRequestLeaveTypeId] = useState("");
	const [requestAcademicYearId, setRequestAcademicYearId] = useState("");
	const [startDate, setStartDate] = useState(todayIso());
	const [endDate, setEndDate] = useState(todayIso());
	const [numberOfDays, setNumberOfDays] = useState("");
	// The working-day count only pre-fills the field until the person types their own number.
	const numberTyped = useRef(false);
	const [reason, setReason] = useState("");

	useEffect(() => {
		if (!staffProfileId) return;
		getStaffProfile(Number(staffProfileId))
			.then(async (found) => {
				setProfile(found);
				setStatusValue(found.status);
				const fetchedPerson = await getPerson(found.personId);
				setPerson(fetchedPerson);
				refreshLoginAccess(fetchedPerson.id);
			})
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load staff profile"))
			.finally(() => setLoading(false));
		// For resolving the reporting-manager's display label only - reporting managers are
		// expected to be active staff, so the roster list (not getStaffProfile) is fine here.
		listStaffProfiles().then(setAllStaffProfiles).catch(() => {});
		listLeaveTypes().then(setLeaveTypes).catch(() => {});
		listAcademicYears().then(setAcademicYears).catch(() => {});
		listRoles().then(setRoles).catch(() => {});
		listCampuses().then(setCampuses).catch(() => {});
		listDepartments().then(setDepartments).catch(() => {});
		listDesignations().then(setDesignations).catch(() => {});
		refreshDocuments();
		refreshLeaveRequests();
		refreshAssignments();
		refreshExits();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [staffProfileId]);

	// Separate from the effect above - useAuth()'s permission set can still be loading on
	// first render, so gating this fetch on staffProfileId alone would capture a stale
	// canViewPayroll=false and never retry once permissions actually resolve to true.
	useEffect(() => {
		if (!staffProfileId || !canViewPayroll) return;
		refreshBankDetails();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [staffProfileId, canViewPayroll]);

	function refreshLoginAccess(personId: number) {
		listMemberships()
			.then((memberships: MembershipResponse[]) => setMemberStatus(memberships.find((m) => m.personId === personId)?.memberStatus ?? null))
			.catch(() => {});
	}

	const grantPasswordInvalid = grantMethod === "password" && (grantPassword.length < 8 || grantPassword.length > 72);
	const grantInvalid = grantRoleId === "" || grantEmail.trim() === "" || grantPasswordInvalid;

	function openGrantDialog() {
		setDialogError(null);
		setGrantEmail(person?.email ?? "");
		setGrantPhone(person?.phone ?? "");
		setGrantRoleId("");
		setGrantCampusId("");
		setGrantMethod("password");
		setGrantPassword(generateTemporaryPassword());
		setGrantDialogOpen(true);
	}

	async function handleGrantLoginAccess(event: FormEvent) {
		event.preventDefault();
		if (!profile || !person || grantRoleId === "" || grantInvalid) return;
		setGrantSubmitting(true);
		setDialogError(null);
		try {
			// One atomic call (login + membership), same as HR > Add staff; a failure leaves no half-made login behind.
			const updated = await giveStaffAccess(profile.id, {
				email: grantEmail,
				phone: grantPhone.trim() === "" ? null : grantPhone,
				roleId: grantRoleId,
				campusId: grantCampusId === "" ? null : grantCampusId,
				...(grantMethod === "password" ? { password: grantPassword } : {}),
			});
			// The claim token is only returned once and lives only in the dialog's own state - keep it out of the profile held
			// in page state (and so out of anything that re-renders or logs that profile).
			const { invite, ...profileWithoutInvite } = updated;
			setProfile({ ...profileWithoutInvite, invite: null });
			setGrantPassword("");
			setGrantDialogOpen(false);
			refreshLoginAccess(person.id);
			if (grantMethod === "invite") {
				setIssuedInvite(invite);
			} else {
				setAccessNotice("Login is active with the temporary password below.");
				setIssuedPassword(grantPassword);
			}
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to give login access");
		} finally {
			setGrantSubmitting(false);
		}
	}

	function refreshDocuments() {
		if (!staffProfileId) return;
		listStaffDocuments(Number(staffProfileId))
			.then(setDocuments)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load documents"));
	}

	function refreshLeaveRequests() {
		if (!staffProfileId) return;
		listLeaveRequests({ staffProfileId: Number(staffProfileId) })
			.then(setLeaveRequests)
			.catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load leave requests"));
	}

	function refreshAssignments() {
		if (!staffProfileId) return;
		listStaffAssignments(Number(staffProfileId)).then(setAssignments).catch(() => {});
	}

	function refreshExits() {
		if (!staffProfileId) return;
		listStaffExits(Number(staffProfileId)).then(setExits).catch(() => {});
	}

	function refreshBankDetails() {
		if (!staffProfileId) return;
		getStaffBankDetails(Number(staffProfileId))
			.then((details) => {
				setBankDetails(details);
				setBankAccountHolderName(details?.bankAccountHolderName ?? "");
				setBankAccountNumber(details?.bankAccountNumber ?? "");
				setBankName(details?.bankName ?? "");
				setBankBranchCode(details?.bankBranchCode ?? "");
				setTaxIdentifier(details?.taxIdentifier ?? "");
			})
			.catch(() => {});
	}

	const accessStatus = profile?.access?.status ?? memberStatus;
	const hasLoginAccess = profile?.access ? profile.access.hasAccess : memberStatus !== null;
	const hasLeft = profile?.status === "RESIGNED" || profile?.status === "TERMINATED";

	function leaveTypeLabel(id: number): string {
		return leaveTypes.find((t) => t.id === id)?.name ?? `Leave type #${id}`;
	}

	async function handleStatusChange() {
		if (!staffProfileId) return;
		try {
			const updated = await changeStaffStatus(Number(staffProfileId), { status: statusValue });
			setProfile(updated);
			setStatusDialogOpen(false);
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to update status");
		}
	}

	async function handleAddDocument(event: FormEvent) {
		event.preventDefault();
		if (!staffProfileId) return;
		setSubmitting(true);
		setDialogError(null);
		try {
			await addStaffDocument(Number(staffProfileId), { documentType, fileReference, fileName, expiryDate: documentExpiryDate || null });
			setDocumentType("");
			setFileReference("");
			setFileName("");
			setDocumentExpiryDate("");
			setDocumentDialogOpen(false);
			refreshDocuments();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to add document");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleVerifyDocument(id: number, verificationStatus: string) {
		try {
			await verifyStaffDocument(id, { verificationStatus });
			refreshDocuments();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to verify document");
		}
	}

	async function handleRaiseRequest(event: FormEvent) {
		event.preventDefault();
		if (!staffProfileId) return;
		setSubmitting(true);
		setDialogError(null);
		try {
			await raiseLeaveRequest({
				staffProfileId: Number(staffProfileId),
				leaveTypeId: Number(requestLeaveTypeId),
				academicYearId: Number(requestAcademicYearId),
				startDate,
				endDate,
				numberOfDays: Number(numberOfDays),
				reason: reason || null,
			});
			setNumberOfDays("");
			numberTyped.current = false;
			setReason("");
			setRequestDialogOpen(false);
			refreshLeaveRequests();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to raise leave request");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleApprove(id: number) {
		try {
			await approveLeaveRequest(id);
			refreshLeaveRequests();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to approve leave request");
		}
	}

	async function handleReject(id: number) {
		try {
			await rejectLeaveRequest(id);
			refreshLeaveRequests();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to reject leave request");
		}
	}

	async function handleCancel(id: number) {
		try {
			await cancelLeaveRequest(id);
			refreshLeaveRequests();
		} catch (err) {
			setError(err instanceof ApiError ? err.message : "Failed to cancel leave request");
		}
	}

	async function handleTransfer(event: FormEvent) {
		event.preventDefault();
		if (!staffProfileId || transferDesignationId === "") return;
		setSubmitting(true);
		setDialogError(null);
		try {
			const updated = await transferStaff(Number(staffProfileId), {
				campusId: transferCampusId === "" ? null : transferCampusId,
				departmentId: transferDepartmentId === "" ? null : transferDepartmentId,
				designationId: transferDesignationId,
				effectiveDate: transferEffectiveDate,
			});
			setProfile(updated);
			setTransferDialogOpen(false);
			refreshAssignments();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to transfer staff member");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleRecordExit(event: FormEvent) {
		event.preventDefault();
		if (!staffProfileId) return;
		setSubmitting(true);
		setDialogError(null);
		try {
			await recordStaffExit(Number(staffProfileId), { exitType, exitDate, reason: exitReason || null });
			const updated = await getStaffProfile(Number(staffProfileId));
			setProfile(updated);
			setStatusValue(updated.status);
			setExitDialogOpen(false);
			refreshExits();
		} catch (err) {
			setDialogError(err instanceof ApiError ? err.message : "Failed to record exit");
		} finally {
			setSubmitting(false);
		}
	}

	async function handleSaveBankDetails(event: FormEvent) {
		event.preventDefault();
		if (!staffProfileId) return;
		setBankSubmitting(true);
		setBankError(null);
		try {
			const saved = await upsertStaffBankDetails(Number(staffProfileId), {
				bankAccountHolderName: bankAccountHolderName || null,
				bankAccountNumber: bankAccountNumber || null,
				bankName: bankName || null,
				bankBranchCode: bankBranchCode || null,
				taxIdentifier: taxIdentifier || null,
			});
			setBankDetails(saved);
			setBankEditing(false);
			setBankNotice("Bank details saved.");
		} catch (err) {
			setBankError(err instanceof ApiError ? err.message : "Failed to save bank details");
		} finally {
			setBankSubmitting(false);
		}
	}

	function fillBankForm(details: StaffBankDetailResponse | null) {
		setBankAccountHolderName(details?.bankAccountHolderName ?? "");
		setBankAccountNumber(details?.bankAccountNumber ?? "");
		setBankName(details?.bankName ?? "");
		setBankBranchCode(details?.bankBranchCode ?? "");
		setTaxIdentifier(details?.taxIdentifier ?? "");
	}

	function startBankEdit() {
		fillBankForm(bankDetails);
		setBankError(null);
		setBankNotice(null);
		setBankEditing(true);
	}

	function cancelBankEdit() {
		fillBankForm(bankDetails);
		setBankError(null);
		setBankEditing(false);
	}

	function startPersonEdit() {
		if (!person) return;
		setPersonForm({
			firstName: person.firstName,
			lastName: person.lastName,
			dateOfBirth: person.dateOfBirth ?? "",
			gender: person.gender ?? "",
			email: person.email ?? "",
			phone: person.phone ?? "",
			address: person.address ?? "",
		});
		setPersonError(null);
		setPersonNotice(null);
		setPersonEditing(true);
	}

	async function handleSavePerson(event: FormEvent) {
		event.preventDefault();
		if (!person) return;
		setPersonSubmitting(true);
		setPersonError(null);
		try {
			const saved = await updatePerson(person.id, {
				firstName: personForm.firstName.trim(),
				lastName: personForm.lastName.trim(),
				dateOfBirth: personForm.dateOfBirth || null,
				gender: personForm.gender || null,
				email: personForm.email.trim() || null,
				phone: personForm.phone.trim() || null,
				address: personForm.address.trim() || null,
			});
			setPerson(saved);
			setPersonEditing(false);
			setPersonNotice("Personal details saved.");
		} catch (err) {
			setPersonError(err instanceof ApiError ? err.message : "Failed to save personal details");
		} finally {
			setPersonSubmitting(false);
		}
	}

	const reportingManager = allStaffProfiles.find((p) => p.id === profile?.reportingManagerId);
	const reportingManagerLabel = reportingManager ? `${reportingManager.employeeCode} — ${reportingManager.designationName}` : "";

	const campusName = campuses.find((c) => c.id === profile?.campusId)?.name ?? "";
	const summary = [profile?.departmentName, campusName].filter(Boolean).join(" · ");
	const canManage = hasAnyPermission(["HR_STAFF_MANAGE"]);
	const showGrantAction = !!profile?.access && !hasLoginAccess && !hasLeft && canGiveAccess;
	const hasMenuActions = canManage || showGrantAction;

	const requestedTab = searchParams.get("tab");
	const activeTab: StaffTab = (STAFF_TABS as readonly string[]).includes(requestedTab ?? "") && (requestedTab !== "bank" || canViewPayroll) ? (requestedTab as StaffTab) : "overview";

	function selectTab(tab: string) {
		const next = new URLSearchParams(searchParams);
		next.set("tab", tab);
		setSearchParams(next);
	}

	function closeMenuThen(action: () => void) {
		return () => {
			setMenuAnchor(null);
			action();
		};
	}

	if (loading) {
		return (
			<Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
				<CircularProgress />
			</Box>
		);
	}

	return (
		<Stack spacing={2}>
			<Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
				<Tooltip title="Back to HR">
					<IconButton onClick={() => navigate("/hr")} aria-label="Back to HR" sx={{ ml: -1 }}>
						<ArrowBackIcon />
					</IconButton>
				</Tooltip>
				<Typography variant="h4" component="h1">
					{person ? `${person.firstName} ${person.lastName}` : `Staff #${staffProfileId}`}
				</Typography>
				{profile?.status === "ACTIVE" && (
					<Tooltip title="Active">
						<Box component="span" role="img" aria-label="Active" tabIndex={0} sx={{ display: "inline-flex" }}>
							<CheckCircleIcon color="success" />
						</Box>
					</Tooltip>
				)}
				{hasMenuActions && (
					<Box sx={{ ml: "auto !important" }}>
						<Tooltip title="More actions">
							<IconButton aria-label="More actions" aria-haspopup="menu" onClick={(e) => setMenuAnchor(e.currentTarget)}>
								<MoreVertIcon />
							</IconButton>
						</Tooltip>
						<Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
							{showGrantAction && (
								<MenuItem onClick={closeMenuThen(openGrantDialog)}>Give login access</MenuItem>
							)}
							{canManage && (
								<MenuItem onClick={closeMenuThen(() => { setDialogError(null); setStatusDialogOpen(true); })}>Change status</MenuItem>
							)}
							{canManage && (
								<MenuItem onClick={closeMenuThen(() => { setDialogError(null); setTransferDialogOpen(true); })}>Transfer</MenuItem>
							)}
							{canManage && (
								<MenuItem disabled={hasLeft} onClick={closeMenuThen(() => { setDialogError(null); setExitDialogOpen(true); })}>
									Record exit
								</MenuItem>
							)}
						</Menu>
					</Box>
				)}
			</Stack>

			{summary && (
				<Typography variant="body1" color="text.secondary">
					{summary}
				</Typography>
			)}

			{error && <Alert severity="error">{error}</Alert>}
			{accessNotice && <Alert severity="success" onClose={() => { setAccessNotice(null); setIssuedPassword(null); }}>
					{accessNotice}
					{issuedPassword && <TemporaryPasswordNotice password={issuedPassword} />}
				</Alert>}

			<Tabs value={activeTab} onChange={(_, value: string) => selectTab(value)} variant="scrollable" scrollButtons="auto">
				<Tab label="Overview" value="overview" />
				<Tab label="Leave" value="leave" />
				<Tab label="Documents" value="documents" />
				{canViewPayroll && <Tab label="Bank & tax" value="bank" />}
				<Tab label="History" value="history" />
			</Tabs>

			{activeTab === "overview" && (
				<Stack spacing={2}>
					<Paper sx={{ p: 3 }}>
						<Stack spacing={2}>
							<SectionHeader title="Personal details" editLabel={canManage && !personEditing && person ? "Edit personal details" : null} onEdit={startPersonEdit} />
							{personNotice && <Alert severity="success" onClose={() => setPersonNotice(null)}>{personNotice}</Alert>}
							{personEditing ? (
								<Stack spacing={2} component="form" onSubmit={handleSavePerson}>
									{personError && <Alert severity="error">{personError}</Alert>}
									<Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
										<TextField label="First name" required value={personForm.firstName} onChange={(e) => setPersonForm({ ...personForm, firstName: e.target.value })} sx={{ minWidth: 220 }} />
										<TextField label="Last name" required value={personForm.lastName} onChange={(e) => setPersonForm({ ...personForm, lastName: e.target.value })} sx={{ minWidth: 220 }} />
										<TextField label="Date of birth" type="date" value={personForm.dateOfBirth} onChange={(e) => setPersonForm({ ...personForm, dateOfBirth: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} sx={{ minWidth: 180 }} />
										<TextField select label="Gender" value={personForm.gender} onChange={(e) => setPersonForm({ ...personForm, gender: e.target.value })} sx={{ minWidth: 180 }}>
											<MenuItem value="">—</MenuItem>
											{GENDER_OPTIONS.map((g) => (
												<MenuItem key={g} value={g}>{g}</MenuItem>
											))}
										</TextField>
										<TextField label="Email" value={personForm.email} onChange={(e) => setPersonForm({ ...personForm, email: e.target.value })} sx={{ minWidth: 220 }} />
										<TextField label="Phone" value={personForm.phone} onChange={(e) => setPersonForm({ ...personForm, phone: e.target.value })} sx={{ minWidth: 180 }} />
										<TextField label="Address" value={personForm.address} onChange={(e) => setPersonForm({ ...personForm, address: e.target.value })} sx={{ minWidth: 300 }} />
									</Box>
									<Box sx={{ display: "flex", gap: 1 }}>
										<Button size="small" onClick={() => setPersonEditing(false)} disabled={personSubmitting}>Cancel</Button>
										<Button type="submit" size="small" variant="contained" disabled={personSubmitting || personForm.firstName.trim() === "" || personForm.lastName.trim() === ""}>Save</Button>
									</Box>
								</Stack>
							) : (
								<Grid container spacing={2}>
									<ViewField label="Name" value={person ? `${person.firstName} ${person.lastName}` : ""} />
									<ViewField label="Date of birth" value={person?.dateOfBirth} />
									<ViewField label="Gender" value={person?.gender} />
									<ViewField label="Email" value={person?.email} />
									<ViewField label="Phone" value={person?.phone} />
									<ViewField label="Address" value={person?.address ?? profile?.address} />
								</Grid>
							)}
						</Stack>
					</Paper>

					<Paper sx={{ p: 3 }}>
						<Stack spacing={2}>
							{/* Job changes go through Transfer / Change status / Record exit (⋮ menu) so assignment history is kept - no direct edit API. */}
							<SectionHeader title="Job details" editLabel={null} onEdit={() => {}} />
							<Grid container spacing={2}>
								<ViewField label="Staff ID" value={profile?.employeeCode} />
								<ViewField label="Designation" value={profile?.designationName} />
								<ViewField label="Department" value={profile?.departmentName} />
								<ViewField label="Campus" value={campusName} />
								<ViewField label="Employment type" value={profile?.employmentType} />
								<ViewField label="Date of joining" value={profile?.dateOfJoining} />
								{profile?.dateOfLeaving && <ViewField label="Date of leaving" value={profile.dateOfLeaving} />}
								<ViewField label="Reports to" value={profile?.reportingManagerId ? reportingManagerLabel : ""} />
								<ViewField label="Status" value={profile?.status} />
							</Grid>
						</Stack>
					</Paper>

					{/* access is null for callers without MEMBERSHIP_VIEW/MANAGE - showing "No login" to them would be a guess, so hide the section. */}
					{profile?.access && (
						<Paper sx={{ p: 3 }}>
							<Stack spacing={2}>
								<SectionHeader title="Login access" editLabel={null} onEdit={() => {}} />
								<Grid container spacing={2}>
									<ViewField label="Status" value={accessStatus ? <MemberStatusChip status={accessStatus} /> : "No login"} />
									<ViewField label="Role" value={profile.access.roleName} />
								</Grid>
								<Typography variant="body2" color="text.secondary">
									{hasLoginAccess
										? `Signs in as ${profile.access.roleName ?? "a member"}`
										: profile.access.status === "INACTIVE"
											? "Access was revoked"
											: "No login — this person cannot sign in"}
								</Typography>
							</Stack>
						</Paper>
					)}

					{person && (
						<ModuleEnabled module="ACADEMICS">
							<Can anyOf={["TIMETABLE_VIEW"]}>
								<TeacherTimetablePanel personId={person.id} />
								<TeacherUnavailabilityPanel personId={person.id} />
							</Can>
						</ModuleEnabled>
					)}
				</Stack>
			)}

			{activeTab === "documents" && (
				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Documents</Typography>
							<Can anyOf={["HR_STAFF_MANAGE"]}>
								<Button size="small" startIcon={<AddIcon />} onClick={() => { setDialogError(null); setDocumentDialogOpen(true); }}>
									Add document
								</Button>
							</Can>
						</Box>

						{documents.length === 0 && <Alert severity="info">No documents on file.</Alert>}

						{documents.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Type</TableCell>
											<TableCell>File name</TableCell>
											<TableCell>Expiry</TableCell>
											<TableCell>Verification</TableCell>
											<TableCell />
										</TableRow>
									</TableHead>
									<TableBody>
										{documents.map((doc) => (
											<TableRow key={doc.id}>
												<TableCell>{doc.documentType}</TableCell>
												<TableCell>{doc.fileName}</TableCell>
												<TableCell>{documentExpiryText(doc.expiryDate)}</TableCell>
												<TableCell>{doc.verificationStatus}</TableCell>
												<TableCell>
													{doc.verificationStatus === "PENDING" && (
														<Can anyOf={["HR_STAFF_MANAGE"]}>
															<Button size="small" onClick={() => handleVerifyDocument(doc.id, "VERIFIED")}>
																Verify
															</Button>
															<Button size="small" color="error" onClick={() => handleVerifyDocument(doc.id, "REJECTED")}>
																Reject
															</Button>
														</Can>
													)}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Stack>
				</Paper>
			)}

			{activeTab === "bank" && canViewPayroll && (
				<Stack spacing={2}>
					<Paper sx={{ p: 3 }}>
						<Stack spacing={2}>
							<SectionHeader title="Bank & tax details" editLabel={!bankEditing ? "Edit bank & tax details" : null} onEdit={startBankEdit} />
							{bankNotice && <Alert severity="success" onClose={() => setBankNotice(null)}>{bankNotice}</Alert>}
							{bankEditing ? (
								<Stack spacing={2} component="form" onSubmit={handleSaveBankDetails}>
									{bankError && <Alert severity="error">{bankError}</Alert>}
									<Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
										<TextField label="Account holder name" value={bankAccountHolderName} onChange={(e) => setBankAccountHolderName(e.target.value)} sx={{ minWidth: 220 }} />
										<TextField label="Account number" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} sx={{ minWidth: 220 }} />
										<TextField label="Bank name" value={bankName} onChange={(e) => setBankName(e.target.value)} sx={{ minWidth: 220 }} />
										<TextField label="Branch code" value={bankBranchCode} onChange={(e) => setBankBranchCode(e.target.value)} sx={{ minWidth: 180 }} />
										<TextField label="Tax identifier" value={taxIdentifier} onChange={(e) => setTaxIdentifier(e.target.value)} sx={{ minWidth: 180 }} />
									</Box>
									<Box sx={{ display: "flex", gap: 1 }}>
										<Button size="small" onClick={cancelBankEdit} disabled={bankSubmitting}>Cancel</Button>
										<Button type="submit" size="small" variant="contained" disabled={bankSubmitting}>Save</Button>
									</Box>
								</Stack>
							) : (
								<Grid container spacing={2}>
									<ViewField label="Account holder name" value={bankDetails?.bankAccountHolderName} />
									<ViewField label="Account number" value={maskAccountNumber(bankDetails?.bankAccountNumber)} />
									<ViewField label="Bank name" value={bankDetails?.bankName} />
									<ViewField label="Branch code" value={bankDetails?.bankBranchCode} />
									<ViewField label="Tax identifier" value={bankDetails?.taxIdentifier} />
								</Grid>
							)}
						</Stack>
					</Paper>
					<ModuleEnabled module="PAYROLL">
						<Can anyOf={["PAYROLL_VIEW"]}>
							<SalaryStructurePanel staffProfileId={Number(staffProfileId)} />
						</Can>
					</ModuleEnabled>
				</Stack>
			)}

			{activeTab === "leave" && (
				<Stack spacing={2}>
				{staffProfileId && <StaffLeaveBalanceCard staffProfileId={Number(staffProfileId)} academicYears={academicYears} />}

				<Paper sx={{ p: 3 }}>
					<Stack spacing={2}>
						<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
							<Typography variant="h6">Leave requests</Typography>
							<Can anyOf={["HR_LEAVE_MANAGE"]}>
								<Button size="small" startIcon={<AddIcon />} onClick={() => { setDialogError(null); setRequestDialogOpen(true); }}>
									Raise request
								</Button>
							</Can>
						</Box>

						{leaveRequests.length === 0 && <Alert severity="info">No leave requests.</Alert>}

						{leaveRequests.length > 0 && (
							<TableContainer>
								<Table size="small">
									<TableHead>
										<TableRow>
											<TableCell>Leave type</TableCell>
											<TableCell>Start</TableCell>
											<TableCell>End</TableCell>
											<TableCell>Days</TableCell>
											<TableCell>Status</TableCell>
											<TableCell />
										</TableRow>
									</TableHead>
									<TableBody>
										{leaveRequests.map((request) => (
											<Fragment key={request.id}>
												<TableRow>
													<TableCell>{leaveTypeLabel(request.leaveTypeId)}</TableCell>
													<TableCell>{request.startDate}</TableCell>
													<TableCell>{request.endDate}</TableCell>
													<TableCell>{request.numberOfDays}</TableCell>
													<TableCell>
														{request.status}
													</TableCell>
													<TableCell>
														{request.status === "APPROVED" && (
															<Button size="small" aria-expanded={coverOpenId === request.id} onClick={() => setCoverOpenId(coverOpenId === request.id ? null : request.id)}>
																{coverOpenId === request.id ? "Hide cover" : "Timetable cover"}
															</Button>
														)}
														{request.status === "PENDING" && (
															<Can anyOf={["HR_LEAVE_MANAGE"]}>
																<Button size="small" onClick={() => handleApprove(request.id)}>
																	Approve
																</Button>
																<Button size="small" color="error" onClick={() => handleReject(request.id)}>
																	Reject
																</Button>
																<Button size="small" onClick={() => handleCancel(request.id)}>
																	Cancel
																</Button>
															</Can>
														)}
													</TableCell>
												</TableRow>
												{request.status === "APPROVED" && coverOpenId === request.id && (
													<TableRow>
														<TableCell colSpan={6}>
															<LeaveCoverPanel personId={profile?.personId ?? null} startDate={request.startDate} endDate={request.endDate} numberOfDays={request.numberOfDays} />
														</TableCell>
													</TableRow>
												)}
											</Fragment>
										))}
									</TableBody>
								</Table>
							</TableContainer>
						)}
					</Stack>
				</Paper>
				</Stack>
			)}

			{activeTab === "history" && (
				<Stack spacing={2}>
					<Paper sx={{ p: 3 }}>
						<Stack spacing={2}>
							<Typography variant="h6">Designation history</Typography>
							{assignments.length === 0 && <Alert severity="info">No designation history.</Alert>}
							{assignments.length > 0 && (
								<TableContainer>
									<Table size="small">
										<TableHead>
											<TableRow>
												<TableCell>Designation</TableCell>
												<TableCell>Start</TableCell>
												<TableCell>End</TableCell>
												<TableCell>Status</TableCell>
											</TableRow>
										</TableHead>
										<TableBody>
											{assignments.map((assignment) => (
												<TableRow key={assignment.id}>
													<TableCell>{assignment.designationName}</TableCell>
													<TableCell>{assignment.startDate}</TableCell>
													<TableCell>{assignment.endDate ?? "—"}</TableCell>
													<TableCell>{assignment.status}</TableCell>
												</TableRow>
											))}
										</TableBody>
									</Table>
								</TableContainer>
							)}
						</Stack>
					</Paper>
					{exits.length > 0 && (
						<Paper sx={{ p: 3 }}>
							<Stack spacing={1}>
								<Typography variant="h6">Exit history</Typography>
								{exits.map((exit) => (
									<Typography variant="body2" color="text.secondary" key={exit.id}>
										{exit.exitType} on {exit.exitDate}
										{exit.reason ? ` — ${exit.reason}` : ""}
									</Typography>
								))}
							</Stack>
						</Paper>
					)}
					{person && (
						<ModuleEnabled module="LIBRARY">
							<BorrowerLoanHistoryPanel personId={person.id} />
						</ModuleEnabled>
					)}
				</Stack>
			)}


			<Dialog open={statusDialogOpen} onClose={() => setStatusDialogOpen(false)} fullWidth maxWidth="xs">
				<DialogTitle>Change status</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<TextField select label="Status" size="small" fullWidth margin="dense" value={statusValue} onChange={(e) => setStatusValue(e.target.value)}>
						{/* ON_LEAVE isn't a selectable target (scheduler-derived), but it must still
						 * appear here - disabled - so the select renders the current value instead of
						 * going blank when a staff member happens to be on leave right now. */}
						{profile?.status === "ON_LEAVE" && (
							<MenuItem value="ON_LEAVE" disabled>
								ON_LEAVE
							</MenuItem>
						)}
						{STAFF_STATUSES.map((status) => (
							<MenuItem key={status} value={status}>
								{status}
							</MenuItem>
						))}
					</TextField>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setStatusDialogOpen(false)}>Cancel</Button>
					<Button variant="contained" onClick={handleStatusChange} disabled={statusValue === profile?.status}>
						Update status
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={documentDialogOpen}
				onClose={() => setDocumentDialogOpen(false)}
				component="form"
				onSubmit={handleAddDocument}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>Add document</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							label="Document type"
							placeholder="ID_PROOF"
							value={documentType}
							onChange={(e) => setDocumentType(e.target.value)}
							required
							autoFocus
							fullWidth
						/>
						<TextField label="File name" value={fileName} onChange={(e) => setFileName(e.target.value)} required fullWidth />
						<TextField
							label="File reference"
							placeholder="Storage key / URL"
							value={fileReference}
							onChange={(e) => setFileReference(e.target.value)}
							required
							fullWidth
						/>
						<TextField
							label="Expiry date (optional)"
							type="date"
							value={documentExpiryDate}
							onChange={(e) => setDocumentExpiryDate(e.target.value)}
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDocumentDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Add
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog
				open={requestDialogOpen}
				onClose={() => setRequestDialogOpen(false)}
				component="form"
				onSubmit={handleRaiseRequest}
				fullWidth
				maxWidth="xs"
			>
				<DialogTitle>Raise leave request</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							select
							label="Leave type"
							value={requestLeaveTypeId}
							onChange={(e) => setRequestLeaveTypeId(e.target.value)}
							required
							autoFocus
							fullWidth
						>
							{leaveTypes.map((type) => (
								<MenuItem key={type.id} value={type.id}>
									{type.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							label="Academic year"
							value={requestAcademicYearId}
							onChange={(e) => setRequestAcademicYearId(e.target.value)}
							required
							fullWidth
						>
							{academicYears.map((year) => (
								<MenuItem key={year.id} value={year.id}>
									{year.name}
								</MenuItem>
							))}
						</TextField>
						<Box sx={{ display: "flex", gap: 2 }}>
							<TextField
								label="Start date"
								type="date"
								value={startDate}
								onChange={(e) => {
									numberTyped.current = false;
									setStartDate(e.target.value);
								}}
								required
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
							<TextField
								label="End date"
								type="date"
								value={endDate}
								onChange={(e) => {
									numberTyped.current = false;
									setEndDate(e.target.value);
								}}
								required
								slotProps={{ inputLabel: { shrink: true } }}
								fullWidth
							/>
						</Box>
						<LeaveDaysHint
							startDate={startDate}
							endDate={endDate}
							campusId={profile?.campusId}
							onWorkingDays={(count) => {
								if (!numberTyped.current) setNumberOfDays(String(count));
							}}
						/>
						<TextField
							label="Number of days"
							type="number"
							value={numberOfDays}
							onChange={(e) => {
								numberTyped.current = true;
								setNumberOfDays(e.target.value);
							}}
							required
							fullWidth
						/>
						<TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} multiline rows={2} fullWidth />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setRequestDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Raise
					</Button>
				</DialogActions>
			</Dialog>

			<StaffInviteDialog invite={issuedInvite} onClose={() => setIssuedInvite(null)} />

			<Dialog open={grantDialogOpen} onClose={() => setGrantDialogOpen(false)} component="form" onSubmit={handleGrantLoginAccess} fullWidth maxWidth="xs">
				<DialogTitle>Give login access</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField label="Login email" type="email" value={grantEmail} onChange={(e) => setGrantEmail(e.target.value)} required fullWidth />
						<TextField label="Login phone (optional)" value={grantPhone} onChange={(e) => setGrantPhone(e.target.value)} fullWidth />
						<TextField
							select
							label="Role"
							value={grantRoleId}
							onChange={(e) => setGrantRoleId(e.target.value === "" ? "" : Number(e.target.value))}
							required
							fullWidth
						>
							{roles
								.filter((role) => role.status === "ACTIVE")
								.map((role) => (
									<MenuItem key={role.id} value={role.id}>
										{role.name}
									</MenuItem>
								))}
						</TextField>
						<TextField
							select
							slotProps={SHOW_EMPTY_OPTION}
							label="Campus"
							value={grantCampusId}
							onChange={(e) => setGrantCampusId(e.target.value === "" ? "" : Number(e.target.value))}
							fullWidth
						>
							<MenuItem value="">All campuses</MenuItem>
							{campuses.map((campus) => (
								<MenuItem key={campus.id} value={campus.id}>
									{campus.name}
								</MenuItem>
							))}
						</TextField>
						<RadioGroup value={grantMethod} onChange={(e) => setGrantMethod(e.target.value as "invite" | "password")}>
							<FormControlLabel value="password" control={<Radio />} label="Set a temporary password" />
							<FormControlLabel value="invite" control={<Radio />} label="Email an invite (they set their own password)" />
						</RadioGroup>
						{grantMethod === "password" && <TemporaryPasswordField value={grantPassword} onChange={setGrantPassword} />}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setGrantDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={grantSubmitting || grantInvalid}>
						{grantMethod === "invite" ? "Send invite" : "Give access"}
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={transferDialogOpen} onClose={() => setTransferDialogOpen(false)} component="form" onSubmit={handleTransfer} fullWidth maxWidth="xs">
				<DialogTitle>Transfer staff member</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField
							select
							slotProps={SHOW_EMPTY_OPTION}
							label="Campus"
							value={transferCampusId}
							onChange={(e) => setTransferCampusId(e.target.value === "" ? "" : Number(e.target.value))}
							fullWidth
						>
							<MenuItem value="">All campuses</MenuItem>
							{campuses.map((campus) => (
								<MenuItem key={campus.id} value={campus.id}>
									{campus.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							label="Department (optional)"
							value={transferDepartmentId}
							onChange={(e) => setTransferDepartmentId(e.target.value === "" ? "" : Number(e.target.value))}
							fullWidth
						>
							<MenuItem value="">No department</MenuItem>
							{departments.map((department) => (
								<MenuItem key={department.id} value={department.id}>
									{department.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							select
							label="Designation"
							value={transferDesignationId}
							onChange={(e) => setTransferDesignationId(e.target.value === "" ? "" : Number(e.target.value))}
							required
							fullWidth
						>
							{designations.map((designation) => (
								<MenuItem key={designation.id} value={designation.id}>
									{designation.name}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Effective date"
							type="date"
							value={transferEffectiveDate}
							onChange={(e) => setTransferEffectiveDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setTransferDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || transferDesignationId === ""}>
						Transfer
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={exitDialogOpen} onClose={() => setExitDialogOpen(false)} component="form" onSubmit={handleRecordExit} fullWidth maxWidth="xs">
				<DialogTitle>Record exit</DialogTitle>
				<DialogContent>
					{dialogError && <DialogErrorAlert>{dialogError}</DialogErrorAlert>}
					<Stack spacing={2} sx={{ mt: 1 }}>
						<TextField select label="Exit type" value={exitType} onChange={(e) => setExitType(e.target.value)} required fullWidth>
							{EXIT_TYPES.map((type) => (
								<MenuItem key={type} value={type}>
									{type}
								</MenuItem>
							))}
						</TextField>
						<TextField
							label="Exit date"
							type="date"
							value={exitDate}
							onChange={(e) => setExitDate(e.target.value)}
							required
							slotProps={{ inputLabel: { shrink: true } }}
							fullWidth
						/>
						<TextField label="Reason" value={exitReason} onChange={(e) => setExitReason(e.target.value)} multiline rows={2} fullWidth />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setExitDialogOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" color="error" disabled={submitting}>
						Record exit
					</Button>
				</DialogActions>
			</Dialog>
		</Stack>
	);
}
