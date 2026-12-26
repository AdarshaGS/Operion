import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Link as RouterLink } from "react-router-dom";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import LinkIcon from "@mui/icons-material/Link";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { listAcademicYears, type AcademicYearResponse } from "../../api/academicYears";
import { listSchoolClasses, type SchoolClassResponse } from "../../api/schoolClasses";
import { filterByCampus, useSelectedCampusId } from "../../layout/selectedCampus";
import { useSelectedAcademicYearId } from "../../layout/selectedAcademicYear";
import { listSections, type SectionResponse } from "../../api/sections";
import { CompactFilterBar, type ActiveFilter } from "../../components/CompactFilterBar";
import { SHOW_EMPTY_OPTION } from "../../components/showEmptyOption";
import { useSchoolClassLabel } from "../../utils/useSchoolClassLabel";
import { AdmissionFeePreview } from "../students/AdmissionFeePreview";
import { Can } from "../../auth/Can";
import { useCan } from "../../auth/useCan";
import { convertApplicant, inquireApplicant } from "../../api/applicants";
import { createPerson, GENDER_OPTIONS } from "../../api/persons";
import {
	admissionApplicantName,
	getAdmissionStatusCounts,
	getApplicantDocuments,
	listAdmissionApplicants,
	listDueFollowUps,
	setWaitlistPosition,
	saveApplicantDocuments,
	transitionApplicant,
	type AdmissionApplicantResponse,
	type AdmissionDocument,
	type AdmissionStatusCounts,
} from "../../api/admissions";
import { ApiError } from "../../api/client";
import { useSuccessStamp } from "../../components/SuccessStampProvider";
import { ApplicantDetailDrawer } from "./ApplicantDetailDrawer";
import { DOC_TYPES, STATUS_FILTERS, allowedNextStages, stageNeedsReason, docLabel, publicFormUrl, statusColor, statusLabel, type StatusFilter } from "./admissionStatus";

const SLUG_KEY = "operion.admissions.orgSlug";
// The backend clamps the page size to 100, so a search can only ever look at the first 100 rows of the selected status.
const SEARCH_FETCH_SIZE = 100;
const NEW_APPLICANT = { firstName: "", lastName: "", dateOfBirth: "", gender: "", phone: "", email: "", source: "", notes: "", guardianName: "", guardianPhone: "", guardianEmail: "" };
const CONVERT_FORM = { admissionNumber: "", admissionDate: "", admissionSource: "", previousSchool: "", tcNumber: "", entranceScore: "" };

function todayIso(): string {
	const d = new Date();
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function errMsg(err: unknown, fallback: string) {
	return err instanceof ApiError ? err.message : fallback;
}

/** Admissions pipeline (#219): public inquiries move through the stages (Move to...), are verified, then admitted as
 * students from the Offered stage. Clicking a row opens the applicant drawer.
 * toolbarSlot is where the search, filter and actions go (the Students page passes its tabs row); omitted, they sit above the list. */
export function AdmissionsPage({ toolbarSlot }: { toolbarSlot?: HTMLElement | null }) {
	// Saving the received-documents checklist (PUT /applicants/{id}/documents) needs STUDENT_MANAGE; viewing it does not.
	const canManageApplicants = useCan("STUDENT_MANAGE");
	const [filter, setFilter] = useState<StatusFilter>("ALL");
	const [followUpDue, setFollowUpDue] = useState(false);
	const [actionsAnchor, setActionsAnchor] = useState<HTMLElement | null>(null);
	const [positionMenu, setPositionMenu] = useState<{ anchor: HTMLElement; applicant: AdmissionApplicantResponse } | null>(null);
	const [positionTarget, setPositionTarget] = useState<AdmissionApplicantResponse | null>(null);
	const [position, setPosition] = useState("");
	const [positionError, setPositionError] = useState<string | null>(null);
	const [reasonError, setReasonError] = useState<string | null>(null);
	const [docsError, setDocsError] = useState<string | null>(null);
	const today = todayIso();
	const [counts, setCounts] = useState<AdmissionStatusCounts | null>(null);
	const [rows, setRows] = useState<AdmissionApplicantResponse[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(0);
	const [size, setSize] = useState(20);
	const [error, setError] = useState<string | null>(null);
	const stamp = useSuccessStamp();
	const [detailTarget, setDetailTarget] = useState<AdmissionApplicantResponse | null>(null);
	const [moveMenu, setMoveMenu] = useState<{ anchor: HTMLElement; applicant: AdmissionApplicantResponse } | null>(null);

	const [approveTarget, setApproveTarget] = useState<AdmissionApplicantResponse | null>(null);
	const [convertForm, setConvertForm] = useState(CONVERT_FORM);
	const [createdStudentId, setCreatedStudentId] = useState<number | null>(null);
	const [feesApplied, setFeesApplied] = useState<string[] | null>(null);
	const classLabel = useSchoolClassLabel();
	const [currentYear, setCurrentYear] = useState<AcademicYearResponse | null>(null);
	const [schoolClasses, setSchoolClasses] = useState<SchoolClassResponse[]>([]);
	const selectedCampusId = useSelectedCampusId();
	const topBarYearId = useSelectedAcademicYearId();
	const [sections, setSections] = useState<SectionResponse[]>([]);
	const [schoolClassId, setSchoolClassId] = useState("");
	const [sectionId, setSectionId] = useState("");
	const [approveError, setApproveError] = useState<string | null>(null);
	const [reasonMove, setReasonMove] = useState<{ applicant: AdmissionApplicantResponse; to: string } | null>(null);
	const [reason, setReason] = useState("");
	const [docsTarget, setDocsTarget] = useState<AdmissionApplicantResponse | null>(null);
	const [docs, setDocs] = useState<AdmissionDocument[]>([]);
	const [docsLoading, setDocsLoading] = useState(false);
	const [linkOpen, setLinkOpen] = useState(false);
	const [slug, setSlug] = useState(() => {
		try {
			return localStorage.getItem(SLUG_KEY) ?? "";
		} catch {
			return "";
		}
	});
	const [copied, setCopied] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [query, setQuery] = useState("");
	const [addOpen, setAddOpen] = useState(false);
	const [addForm, setAddForm] = useState(NEW_APPLICANT);
	const [addError, setAddError] = useState<string | null>(null);
	const [years, setYears] = useState<AcademicYearResponse[]>([]);
	const [addYearId, setAddYearId] = useState("");

	// The applicants endpoint has no text search, so while a query is typed the first SEARCH_FETCH_SIZE rows of the
	// selected status are fetched and filtered here (pagination is hidden meanwhile).
	const searching = query.trim() !== "";

	// Only the latest request may write rows/total/counts, so a slow earlier response (old filter, old page) can't overwrite a newer one.
	const requestSeq = useRef(0);

	// Keeps the open drawer's applicant in step with the refreshed rows (verified, stage, position...).
	const syncDrawer = useCallback((list: AdmissionApplicantResponse[]) => {
		setDetailTarget((prev) => (prev ? (list.find((a) => a.id === prev.id) ?? prev) : prev));
	}, []);

	const refresh = useCallback(() => {
		const seq = ++requestSeq.current;
		const isLatest = () => seq === requestSeq.current;
		getAdmissionStatusCounts()
			.then((c) => {
				if (isLatest()) setCounts(c);
			})
			.catch(() => {});
		if (followUpDue) {
			// Due follow-ups come from their own endpoint (all stages); the status filter is applied here.
			listDueFollowUps(today)
				.then((list) => {
					if (!isLatest()) return;
					const matching = list.filter((a) => filter === "ALL" || a.status === filter);
					setRows(matching);
					setTotal(matching.length);
					syncDrawer(matching);
				})
				.catch((err) => {
					if (isLatest()) setError(errMsg(err, "Failed to load due follow-ups"));
				});
			return;
		}
		listAdmissionApplicants(filter, searching ? 0 : page, searching ? SEARCH_FETCH_SIZE : size)
			.then((result) => {
				if (!isLatest()) return;
				setRows(result.content);
				setTotal(result.totalElements);
				syncDrawer(result.content);
			})
			.catch((err) => {
				if (isLatest()) setError(errMsg(err, "Failed to load applicants"));
			});
	}, [syncDrawer, filter, followUpDue, today, page, size, searching]);

	useEffect(refresh, [refresh]);

	async function handleAddApplicant(event: FormEvent) {
		event.preventDefault();
		setSubmitting(true);
		setAddError(null);
		try {
			const person = await createPerson({
				firstName: addForm.firstName,
				lastName: addForm.lastName,
				dateOfBirth: addForm.dateOfBirth || null,
				gender: addForm.gender,
				phone: addForm.phone || null,
				email: addForm.email || null,
			});
			await inquireApplicant({
				personId: person.id,
				inquiryDate: new Date().toISOString().slice(0, 10),
				source: addForm.source || null,
				notes: addForm.notes || null,
				targetAcademicYearId: addYearId ? Number(addYearId) : null,
				guardianName: addForm.guardianName.trim() || null,
				guardianPhone: addForm.guardianPhone.trim() || null,
				guardianEmail: addForm.guardianEmail.trim() || null,
			});
			setAddForm(NEW_APPLICANT);
			setAddOpen(false);
			refresh();
		} catch (err) {
			setAddError(errMsg(err, "Failed to add applicant"));
		} finally {
			setSubmitting(false);
		}
	}

	// "Admission for year" defaults to the year picked in the top bar (or the current one) each time the form opens.
	useEffect(() => {
		if (!addOpen) return;
		let cancelled = false;
		listAcademicYears()
			.then((list) => {
				if (cancelled) return;
				setYears(list);
				const preset = (topBarYearId !== null ? list.find((y) => y.id === topBarYearId) : undefined) ?? list.find((y) => y.current);
				setAddYearId(preset ? String(preset.id) : "");
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [addOpen, topBarYearId]);

	function setAddField<K extends keyof typeof NEW_APPLICANT>(key: K) {
		return (event: React.ChangeEvent<HTMLInputElement>) => setAddForm((prev) => ({ ...prev, [key]: event.target.value }));
	}

	const needle = query.trim().toLowerCase();
	const filtered = needle
		? rows.filter((a) =>
				[admissionApplicantName(a), a.guardianName, a.guardianPhone, a.guardianEmail].some((v) => v?.toLowerCase().includes(needle)),
			)
		: rows;
	const waitlistView = filter === "WAITLISTED";
	const visibleRows = followUpDue
		? [...filtered].sort((a, b) => (a.nextFollowUpDate ?? "").localeCompare(b.nextFollowUpDate ?? ""))
		: waitlistView
			? [...filtered].sort((a, b) => (a.waitlistPosition ?? Infinity) - (b.waitlistPosition ?? Infinity))
			: filtered;

	function chooseStatus(s: StatusFilter) {
		setFilter(s);
		setPage(0);
	}

	function chooseFollowUpDue(due: boolean) {
		setFollowUpDue(due);
		setPage(0);
	}

	const activeFilters: ActiveFilter[] = [
		...(filter !== "ALL" ? [{ key: "status", label: `Status: ${statusLabel(filter)}`, onDelete: () => chooseStatus("ALL") }] : []),
		...(followUpDue ? [{ key: "followUp", label: "Follow-up due", onDelete: () => chooseFollowUpDue(false) }] : []),
	];

	function clearFilters() {
		setQuery("");
		chooseStatus("ALL");
		chooseFollowUpDue(false);
	}

	// The queue length of the applicant's class isn't known here (only the loaded page is), so only "1 or more" is checked;
	// the backend validates the upper bound ("Position must be between 1 and N") and that message is shown in the dialog.
	const parsedPosition = Number(position);
	const positionValid = Number.isInteger(parsedPosition) && parsedPosition >= 1;

	async function handleSavePosition(event: FormEvent) {
		event.preventDefault();
		if (!positionTarget || !positionValid) return;
		setSubmitting(true);
		setPositionError(null);
		try {
			await setWaitlistPosition(positionTarget.id, parsedPosition);
			setPositionTarget(null);
			refresh();
		} catch (err) {
			// The dialog stays open with the typed position; the error shows inside it.
			setPositionError(errMsg(err, "Failed to change the position"));
		} finally {
			setSubmitting(false);
		}
	}

	/** Moves the applicant; resolves to null on success or the error message (the caller decides where to show it). */
	async function moveTo(a: AdmissionApplicantResponse, to: string, why?: string): Promise<string | null> {
		try {
			await transitionApplicant(a.id, to, why);
			stamp.show(`Moved to ${statusLabel(to)}`);
			refresh();
			return null;
		} catch (err) {
			return errMsg(err, "Failed to move the applicant");
		}
	}

	function chooseStage(a: AdmissionApplicantResponse, to: string) {
		setMoveMenu(null);
		if (stageNeedsReason(to)) {
			setReason("");
			setReasonError(null);
			setReasonMove({ applicant: a, to });
		} else {
			setError(null);
			void moveTo(a, to).then((msg) => {
				if (msg) setError(msg);
			});
		}
	}

	// Approval enrols into the academic year picked in the top bar (the current year when none), so the pickers list that year's classes; the class is prefilled
	// from the applicant's desired grade when one of them matches.
	useEffect(() => {
		if (!approveTarget) return;
		let cancelled = false;
		listAcademicYears()
			.then((years) => {
				const year = (topBarYearId !== null ? years.find((y) => y.id === topBarYearId) : undefined) ?? years.find((y) => y.current) ?? null;
				if (cancelled || !year) return;
				setCurrentYear(year);
				return listSchoolClasses(year.id).then((classes) => {
					if (cancelled) return;
					const campusClasses = filterByCampus(classes, selectedCampusId);
					setSchoolClasses(campusClasses);
					const match = campusClasses.find((c) => c.gradeLevelId === approveTarget.desiredGrade?.id);
					if (match) setSchoolClassId(String(match.id));
				});
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [approveTarget, selectedCampusId, topBarYearId]);

	useEffect(() => {
		setSectionId("");
		setSections([]);
		if (!schoolClassId) return;
		listSections(Number(schoolClassId)).then(setSections).catch(() => {});
	}, [schoolClassId]);

	async function handleApprove(event: FormEvent) {
		event.preventDefault();
		if (!approveTarget) return;
		setSubmitting(true);
		setApproveError(null);
		try {
			const admitted = await convertApplicant(approveTarget.id, {
				admissionNumber: convertForm.admissionNumber || null,
				admissionDate: convertForm.admissionDate,
				admissionSource: convertForm.admissionSource || null,
				previousSchool: convertForm.previousSchool || null,
				tcNumber: convertForm.tcNumber || null,
				entranceScore: convertForm.entranceScore ? Number(convertForm.entranceScore) : null,
				...(sectionId ? { academicYearId: currentYear?.id ?? null, sectionId: Number(sectionId) } : {}),
			});
			setFeesApplied(admitted.enrollment ? admitted.feesApplied : null);
			setCreatedStudentId(admitted.id);
			setConvertForm(CONVERT_FORM);
			refresh();
		} catch (err) {
			setApproveError(errMsg(err, "Failed to approve applicant"));
		} finally {
			setSubmitting(false);
		}
	}

	function closeApprove() {
		setApproveTarget(null);
		setCreatedStudentId(null);
		setFeesApplied(null);
		setSchoolClassId("");
		setSectionId("");
		setSchoolClasses([]);
		setApproveError(null);
	}

	async function handleReasonMove(event: FormEvent) {
		event.preventDefault();
		if (!reasonMove || !reason.trim()) return;
		setSubmitting(true);
		setReasonError(null);
		const msg = await moveTo(reasonMove.applicant, reasonMove.to, reason.trim());
		if (msg) {
			// Keep the dialog open with the typed reason so it can be retried.
			setReasonError(msg);
		} else {
			setReasonMove(null);
			setReason("");
		}
		setSubmitting(false);
	}

	function openDocs(a: AdmissionApplicantResponse) {
		setDocsTarget(a);
		setDocsError(null);
		setDocsLoading(true);
		setDocs(DOC_TYPES.map((docType) => ({ docType, received: false })));
		getApplicantDocuments(a.id)
			.then((saved) => setDocs(DOC_TYPES.map((docType) => ({ docType, received: saved.find((d) => d.docType === docType)?.received ?? false }))))
			.catch((err) => setDocsError(errMsg(err, "Failed to load documents")))
			.finally(() => setDocsLoading(false));
	}

	async function saveDocs() {
		if (!docsTarget) return;
		setSubmitting(true);
		setDocsError(null);
		try {
			await saveApplicantDocuments(docsTarget.id, docs);
			setDocsTarget(null);
		} catch (err) {
			setDocsError(errMsg(err, "Failed to save documents"));
		} finally {
			setSubmitting(false);
		}
	}

	function updateSlug(value: string) {
		setSlug(value);
		setCopied(false);
		try {
			localStorage.setItem(SLUG_KEY, value);
		} catch {
			/* storage unavailable - the field still works for this session */
		}
	}

	const link = slug.trim() ? publicFormUrl(window.location.origin, slug) : "";

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(link);
			setCopied(true);
		} catch {
			setError("Couldn't copy automatically - select the link and copy it manually");
		}
	}

	const toolbar = (
		<>
			<CompactFilterBar
				iconOnly
				searchValue={query}
				onSearchChange={setQuery}
				searchLabel="Search applicants"
				searchPlaceholder="Applicant or guardian name, phone, email"
				activeFilters={activeFilters}
				onClearAll={clearFilters}
				endSlot={
					<IconButton aria-label="Admission actions" aria-haspopup="menu" aria-expanded={actionsAnchor !== null} onClick={(e) => setActionsAnchor(e.currentTarget)}>
						<MoreVertIcon />
					</IconButton>
				}
			>
				<TextField select label="Status" size="small" value={filter} onChange={(e) => chooseStatus(e.target.value as StatusFilter)}>
					{STATUS_FILTERS.map((s) => (
						<MenuItem key={s} value={s}>
							{`${statusLabel(s)}${counts ? ` (${counts[s] ?? 0})` : ""}`}
						</MenuItem>
					))}
				</TextField>
				<FormControlLabel control={<Checkbox size="small" checked={followUpDue} onChange={(e) => chooseFollowUpDue(e.target.checked)} />} label="Follow-up due" />
			</CompactFilterBar>

			<Menu
				anchorEl={actionsAnchor}
				open={actionsAnchor !== null}
				onClose={() => setActionsAnchor(null)}
				anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
				transformOrigin={{ vertical: "top", horizontal: "right" }}
			>
				{canManageApplicants && (
					<MenuItem
						onClick={() => {
							setActionsAnchor(null);
							setAddOpen(true);
						}}
					>
						<ListItemIcon><AddIcon fontSize="small" /></ListItemIcon>
						Add applicant
					</MenuItem>
				)}
				<MenuItem
					onClick={() => {
						setActionsAnchor(null);
						setLinkOpen(true);
					}}
				>
					<ListItemIcon><LinkIcon fontSize="small" /></ListItemIcon>
					Public form link
				</MenuItem>
			</Menu>
		</>
	);

	return (
		<>
			<Stack spacing={2}>
				{toolbarSlot === undefined ? toolbar : toolbarSlot && createPortal(toolbar, toolbarSlot)}

				{error && (
					<Alert severity="error" onClose={() => setError(null)}>
						{error}
					</Alert>
				)}

				{visibleRows.length === 0 ? (
					<Alert severity="info">
						{searching
							? `No applicants${filter === "ALL" ? "" : ` marked ${statusLabel(filter)}`} match "${query.trim()}".`
							: `No applicants${filter === "ALL" ? " yet - use Add applicant, or share the public form link, to start receiving enquiries" : ` marked ${statusLabel(filter)}`}.`}
					</Alert>
				) : (
					<TableContainer component={Paper}>
						<Table>
							<TableHead>
								<TableRow>
									{waitlistView && <TableCell>Position</TableCell>}
									<TableCell>Applicant</TableCell>
									<TableCell>Date of birth</TableCell>
									<TableCell>Class</TableCell>
									<TableCell>Guardian</TableCell>
									<TableCell>Enquiry date</TableCell>
									<TableCell>Status</TableCell>
									<TableCell />
								</TableRow>
							</TableHead>
							<TableBody>
								{visibleRows.map((a) => {
									const nextStages = allowedNextStages(a.status);
									return (
										<TableRow key={a.id} hover sx={{ cursor: "pointer" }} onClick={() => setDetailTarget(a)}>
											{waitlistView && <TableCell>{a.waitlistPosition ?? "—"}</TableCell>}
											<TableCell>
												{admissionApplicantName(a)}
												{a.nextFollowUpDate && a.nextFollowUpDate <= today && (
													<Typography
														variant="caption"
														color={a.nextFollowUpDate < today ? "error" : "text.secondary"}
														sx={{ display: "block", fontWeight: a.nextFollowUpDate < today ? 600 : undefined }}
														data-testid={a.nextFollowUpDate < today ? "follow-up-overdue" : "follow-up-due"}
													>
														Follow-up due {a.nextFollowUpDate}
													</Typography>
												)}
											</TableCell>
											<TableCell>{a.dateOfBirth ?? "—"}</TableCell>
											<TableCell>{a.desiredGrade?.name ?? "—"}</TableCell>
											<TableCell>
												{a.guardianName ?? "—"}
												{a.guardianPhone && (
													<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
														{a.guardianPhone}
														{a.guardianEmail ? ` · ${a.guardianEmail}` : ""}
													</Typography>
												)}
											</TableCell>
											<TableCell>{a.inquiryDate}</TableCell>
											<TableCell>
												<Chip label={statusLabel(a.status)} color={statusColor(a.status)} size="small" />
												{a.status === "REJECTED" && a.rejectionReason && (
													<Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
														{a.rejectionReason}
													</Typography>
												)}
											</TableCell>
												<TableCell align="right" sx={{ whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
													<Button size="small" onClick={() => openDocs(a)}>
														Documents
													</Button>
													<Can anyOf={["STUDENT_MANAGE"]}>
														{nextStages.length > 0 && (
															<Button size="small" onClick={(e) => setMoveMenu({ anchor: e.currentTarget, applicant: a })}>
																Move to…
															</Button>
														)}
														{a.status === "OFFERED" && (
															<Tooltip title={a.verifiedAt ? "" : "Verify the record first"}>
																<span>
																	<Button size="small" color="success" disabled={!a.verifiedAt} onClick={() => setApproveTarget(a)}>
																		Admit
																	</Button>
																</span>
															</Tooltip>
														)}
													</Can>
													{canManageApplicants && a.status === "WAITLISTED" && (
														<IconButton size="small" aria-label={`Actions for ${admissionApplicantName(a)}`} onClick={(e) => setPositionMenu({ anchor: e.currentTarget, applicant: a })}>
															<MoreVertIcon fontSize="small" />
														</IconButton>
													)}

												</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</TableContainer>
				)}

				{searching && total > rows.length && (
					<Typography variant="caption" color="text.secondary">
						Showing the first {rows.length} of {total} applicants - refine your search or narrow by status to find older records.
					</Typography>
				)}

				{/* A single page of results needs no pager; Math.min keeps it if a smaller page size was chosen earlier. */}
				{!searching && !followUpDue && total > Math.min(size, 20) && (
				<TablePagination
					component="div"
					count={total}
					page={page}
					rowsPerPage={size}
					rowsPerPageOptions={[10, 20, 50]}
					onPageChange={(_, p) => setPage(p)}
					onRowsPerPageChange={(e) => {
						setSize(Number(e.target.value));
						setPage(0);
					}}
				/>
				)}
			</Stack>

			<Menu anchorEl={positionMenu?.anchor} open={positionMenu !== null} onClose={() => setPositionMenu(null)}>
				<MenuItem
					onClick={() => {
						if (positionMenu) {
							setPositionTarget(positionMenu.applicant);
							setPositionError(null);
							setPosition(String(positionMenu.applicant.waitlistPosition ?? ""));
						}
						setPositionMenu(null);
					}}
				>
					Change position
				</MenuItem>
			</Menu>

			<Dialog open={positionTarget !== null} onClose={() => setPositionTarget(null)} component="form" onSubmit={handleSavePosition} fullWidth maxWidth="xs">
				<DialogTitle>Change position - {positionTarget ? admissionApplicantName(positionTarget) : ""}</DialogTitle>
				<DialogContent>
					{positionError && (
						<Alert severity="error" sx={{ mt: 1 }}>
							{positionError}
						</Alert>
					)}
					<TextField
						label="New position"
						type="number"
						value={position}
						onChange={(e) => setPosition(e.target.value)}
						required
						autoFocus
						fullWidth
						sx={{ mt: 1 }}
						helperText="1 or more; the others move to make room"
						error={position !== "" && !positionValid}
						slotProps={{ htmlInput: { min: 1 } }}
					/>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setPositionTarget(null)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting || !positionValid}>
						Save
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={addOpen} onClose={() => setAddOpen(false)} component="form" onSubmit={handleAddApplicant} fullWidth maxWidth="sm">
				<DialogTitle>Add applicant</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						{addError && <Alert severity="error">{addError}</Alert>}
						<Stack direction="row" spacing={2}>
							<TextField label="First name" value={addForm.firstName} onChange={setAddField("firstName")} required autoFocus fullWidth />
							<TextField label="Last name" value={addForm.lastName} onChange={setAddField("lastName")} required fullWidth />
						</Stack>
						<Stack direction="row" spacing={2}>
							<TextField label="Date of birth" type="date" value={addForm.dateOfBirth} onChange={setAddField("dateOfBirth")} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
							<TextField select label="Gender" value={addForm.gender} onChange={setAddField("gender")} required fullWidth>
								{GENDER_OPTIONS.map((g) => (
									<MenuItem key={g} value={g}>
										{g}
									</MenuItem>
								))}
							</TextField>
						</Stack>
						<Stack direction="row" spacing={2}>
							<TextField label="Phone" value={addForm.phone} onChange={setAddField("phone")} fullWidth />
							<TextField label="Email" type="email" value={addForm.email} onChange={setAddField("email")} fullWidth />
						</Stack>
						<TextField
							label="Guardian name"
							value={addForm.guardianName}
							onChange={setAddField("guardianName")}
							helperText="Guardian name and phone are needed before the record can be verified"
							slotProps={{ htmlInput: { maxLength: 200 } }}
							fullWidth
						/>
						<Stack direction="row" spacing={2}>
							<TextField label="Guardian phone" type="tel" value={addForm.guardianPhone} onChange={setAddField("guardianPhone")} slotProps={{ htmlInput: { maxLength: 30 } }} fullWidth />
							<TextField label="Guardian email" type="email" value={addForm.guardianEmail} onChange={setAddField("guardianEmail")} slotProps={{ htmlInput: { maxLength: 200 } }} fullWidth />
						</Stack>
						<TextField select label="Admission for year" value={addYearId} onChange={(e) => setAddYearId(e.target.value)} slotProps={SHOW_EMPTY_OPTION} fullWidth>
							<MenuItem value="">Not set</MenuItem>
							{years.map((y) => (
								<MenuItem key={y.id} value={String(y.id)}>
									{y.name}
								</MenuItem>
							))}
						</TextField>
						<TextField label="Source (walk-in, referral...)" value={addForm.source} onChange={setAddField("source")} fullWidth />
						<TextField label="Notes" value={addForm.notes} onChange={setAddField("notes")} multiline minRows={2} fullWidth />
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setAddOpen(false)}>Cancel</Button>
					<Button type="submit" variant="contained" disabled={submitting}>
						Add
					</Button>
				</DialogActions>
			</Dialog>

			<Dialog open={approveTarget !== null} onClose={closeApprove} component="form" onSubmit={handleApprove} fullWidth maxWidth="sm">
				<DialogTitle>Admit {approveTarget ? admissionApplicantName(approveTarget) : ""}</DialogTitle>
				<DialogContent>
					{createdStudentId !== null ? (
						<Alert severity="success" sx={{ mt: 1 }}>
							{feesApplied !== null
								? `Admitted and enrolled. ${feesApplied.length > 0 ? `Fees applied: ${feesApplied.join(", ")}.` : "No class fees were applied."}`
								: "Admitted as a student. Class fees will be applied once the student is enrolled."}{" "}
							<RouterLink to={`/students/${createdStudentId}`}>Open student record</RouterLink>
						</Alert>
					) : (
						<Stack spacing={2} sx={{ mt: 1 }}>
							{approveError && <Alert severity="error">{approveError}</Alert>}
							<Typography variant="body2" color="text.secondary">
								Approving admits the applicant as a student. Pick a class and section to enrol them now and apply the class fees; otherwise fees apply once the student is enrolled.
							</Typography>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField select slotProps={SHOW_EMPTY_OPTION} label="Class" value={schoolClassId} onChange={(e) => setSchoolClassId(e.target.value)} fullWidth>
									<MenuItem value="">Enrol later</MenuItem>
									{schoolClasses.map((c) => (
										<MenuItem key={c.id} value={String(c.id)}>
											{classLabel(c)}
										</MenuItem>
									))}
								</TextField>
								<TextField select slotProps={SHOW_EMPTY_OPTION} label="Section" value={sectionId} onChange={(e) => setSectionId(e.target.value)} disabled={!schoolClassId} fullWidth>
									<MenuItem value="">Enrol later</MenuItem>
									{sections.map((sec) => (
										<MenuItem key={sec.id} value={String(sec.id)}>
											{sec.name}
										</MenuItem>
									))}
								</TextField>
							</Stack>
							<AdmissionFeePreview academicYearId={currentYear ? String(currentYear.id) : ""} sectionId={sectionId} />
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField
									label="Admission number"
									helperText="Leave blank to auto-generate"
									value={convertForm.admissionNumber}
									onChange={(e) => setConvertForm((p) => ({ ...p, admissionNumber: e.target.value }))}
									fullWidth
								/>
								<TextField
									label="Admission date"
									type="date"
									value={convertForm.admissionDate}
									onChange={(e) => setConvertForm((p) => ({ ...p, admissionDate: e.target.value }))}
									required
									fullWidth
									slotProps={{ inputLabel: { shrink: true } }}
								/>
							</Stack>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField label="Admission source" value={convertForm.admissionSource} onChange={(e) => setConvertForm((p) => ({ ...p, admissionSource: e.target.value }))} fullWidth />
								<TextField label="Previous school" value={convertForm.previousSchool} onChange={(e) => setConvertForm((p) => ({ ...p, previousSchool: e.target.value }))} fullWidth />
							</Stack>
							<Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
								<TextField label="TC number" value={convertForm.tcNumber} onChange={(e) => setConvertForm((p) => ({ ...p, tcNumber: e.target.value }))} fullWidth />
								<TextField label="Entrance score" type="number" value={convertForm.entranceScore} onChange={(e) => setConvertForm((p) => ({ ...p, entranceScore: e.target.value }))} fullWidth />
							</Stack>
						</Stack>
					)}
				</DialogContent>
				<DialogActions>
					<Button onClick={closeApprove}>{createdStudentId !== null ? "Close" : "Cancel"}</Button>
					{createdStudentId === null && (
						<Button type="submit" variant="contained" disabled={submitting || !convertForm.admissionDate}>
							{sectionId ? "Approve, admit and enrol" : "Approve and admit"}
						</Button>
					)}
				</DialogActions>
			</Dialog>

			<Menu anchorEl={moveMenu?.anchor} open={moveMenu !== null} onClose={() => setMoveMenu(null)}>
				{moveMenu &&
					allowedNextStages(moveMenu.applicant.status).map((to) => (
						<MenuItem key={to} onClick={() => chooseStage(moveMenu.applicant, to)}>
							{statusLabel(to)}
						</MenuItem>
					))}
			</Menu>

			<Dialog open={reasonMove !== null} onClose={() => setReasonMove(null)} component="form" onSubmit={handleReasonMove} fullWidth maxWidth="xs">
				<DialogTitle>
					Move {reasonMove ? admissionApplicantName(reasonMove.applicant) : ""} to {reasonMove ? statusLabel(reasonMove.to) : ""}
				</DialogTitle>
				<DialogContent>
					{reasonError && (
						<Alert severity="error" sx={{ mt: 1 }}>
							{reasonError}
						</Alert>
					)}
					<TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus multiline rows={3} fullWidth sx={{ mt: 1 }} />
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setReasonMove(null)}>Cancel</Button>
					<Button type="submit" color="error" variant="contained" disabled={submitting || !reason.trim()}>
						Confirm
					</Button>
				</DialogActions>
			</Dialog>

			<ApplicantDetailDrawer applicant={detailTarget} onClose={() => setDetailTarget(null)} onChanged={refresh} />

			<Dialog open={docsTarget !== null} onClose={() => setDocsTarget(null)} fullWidth maxWidth="xs">
				<DialogTitle>Documents - {docsTarget ? admissionApplicantName(docsTarget) : ""}</DialogTitle>
				<DialogContent>
					{docsError && (
						<Alert severity="error" sx={{ mb: 1 }}>
							{docsError}
						</Alert>
					)}
					<Stack>
						{docs.map((d) => (
							<FormControlLabel
								key={d.docType}
								label={docLabel(d.docType)}
								control={
									<Checkbox
										checked={d.received}
										disabled={docsLoading || !canManageApplicants}
										onChange={(e) => setDocs((prev) => prev.map((x) => (x.docType === d.docType ? { ...x, received: e.target.checked } : x)))}
									/>
								}
							/>
						))}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setDocsTarget(null)}>Close</Button>
					<Can anyOf={["STUDENT_MANAGE"]}>
						<Button variant="contained" onClick={saveDocs} disabled={submitting || docsLoading}>
							Save
						</Button>
					</Can>
				</DialogActions>
			</Dialog>

			<Dialog open={linkOpen} onClose={() => setLinkOpen(false)} fullWidth maxWidth="sm">
				<DialogTitle>Public admission form link</DialogTitle>
				<DialogContent>
					<Stack spacing={2} sx={{ mt: 1 }}>
						<Typography variant="body2" color="text.secondary">
							Share this link with parents - no login needed. Enter your organisation's login identifier (the slug you sign in with).
						</Typography>
						<TextField label="Organisation slug" value={slug} onChange={(e) => updateSlug(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} fullWidth />
						{link && <TextField label="Link" value={link} fullWidth slotProps={{ input: { readOnly: true } }} onFocus={(e) => e.target.select()} />}
						{copied && <Alert severity="success">Link copied.</Alert>}
					</Stack>
				</DialogContent>
				<DialogActions>
					<Button onClick={() => setLinkOpen(false)}>Close</Button>
					<Button variant="contained" onClick={copyLink} disabled={!link}>
						Copy link
					</Button>
				</DialogActions>
			</Dialog>
		</>
	);
}
