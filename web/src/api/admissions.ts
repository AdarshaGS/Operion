import { api, type PageResponse } from "./client";

/** Row of the Admissions review queue. Person-name fields are all optional because the
 * backend contract names them loosely - see admissionApplicantName(). */
export interface AdmissionApplicantResponse {
	id: number;
	personId?: number;
	personName?: string | null;
	firstName?: string | null;
	lastName?: string | null;
	dateOfBirth: string | null;
	desiredGrade: { id: number; name: string } | null;
	guardianName: string | null;
	guardianPhone: string | null;
	guardianEmail: string | null;
	status: string;
	inquiryDate: string;
	rejectionReason: string | null;
	source?: string | null;
	notes?: string | null;
	gender?: string | null;
	waitlistPosition?: number | null;
	nextFollowUpDate?: string | null;
	verifiedByUserId?: number | null;
	verifiedAt?: string | null;
	admissionFeeAmount?: number | null;
	admissionFeeMode?: string | null;
	admissionFeeReference?: string | null;
	admissionFeePaidOn?: string | null;
}

export type AdmissionStatusCounts = Record<
	"ALL" | "ENQUIRY" | "APPLICATION" | "ASSESSMENT" | "OFFERED" | "WAITLISTED" | "CONVERTED" | "REJECTED" | "WITHDRAWN",
	number
>;

export interface AdmissionDocument {
	docType: string;
	received: boolean;
}

export function admissionApplicantName(a: AdmissionApplicantResponse): string {
	return a.personName || [a.firstName, a.lastName].filter(Boolean).join(" ") || `Applicant #${a.id}`;
}

export function listAdmissionApplicants(status: string | null, page: number, size: number): Promise<PageResponse<AdmissionApplicantResponse>> {
	const params = new URLSearchParams({ page: String(page), size: String(size) });
	if (status && status !== "ALL") params.set("status", status);
	return api.get<PageResponse<AdmissionApplicantResponse>>(`/api/v1/applicants?${params}`);
}

export function getAdmissionStatusCounts(): Promise<AdmissionStatusCounts> {
	return api.get<AdmissionStatusCounts>("/api/v1/applicants/status-counts");
}

export function startApplicantReview(id: number): Promise<unknown> {
	return api.post(`/api/v1/applicants/${id}/start-review`);
}

export function rejectApplicantWithReason(id: number, reason: string): Promise<unknown> {
	return api.post(`/api/v1/applicants/${id}/reject`, { reason });
}

export function getApplicantDocuments(id: number): Promise<AdmissionDocument[]> {
	return api.get<AdmissionDocument[]>(`/api/v1/applicants/${id}/documents`);
}

export function saveApplicantDocuments(id: number, docs: AdmissionDocument[]): Promise<AdmissionDocument[]> {
	return api.put<AdmissionDocument[]>(`/api/v1/applicants/${id}/documents`, docs);
}

// ---- Pipeline (stage moves, history, follow-ups, documents, assessment, fee, verification) ----

export interface StageHistoryEntry {
	id: number;
	fromStatus: string | null;
	toStatus: string;
	reason: string | null;
	notes: string | null;
	changedByUserId: number | null;
	changedAt: string;
}

export type FollowUpChannel = "CALL" | "VISIT" | "EMAIL" | "SMS" | "OTHER";

export interface FollowUpResponse {
	id: number;
	applicantId: number;
	followUpDate: string;
	channel: FollowUpChannel;
	notes: string | null;
	outcome: string | null;
	nextFollowUpDate: string | null;
	assignedUserId: number | null;
	createdBy: number | null;
	createdAt: string;
}

export interface LogFollowUpRequest {
	followUpDate: string;
	channel: FollowUpChannel;
	notes?: string | null;
	outcome?: string | null;
	nextFollowUpDate?: string | null;
	assignedUserId?: number | null;
}

export interface WaitlistResponse {
	gradeLevelId: number;
	academicYearId: number | null;
	seats: { capacity: number | null; enrolled: number; available: number | null };
	entries: AdmissionApplicantResponse[];
}

export type DocumentVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export interface ApplicantDocumentFile {
	id: number;
	applicantId: number;
	docType: string;
	fileReference: string;
	fileUrl: string | null;
	fileName: string;
	mimeType: string | null;
	verificationStatus: DocumentVerificationStatus;
	verifiedByUserId: number | null;
	verifiedAt: string | null;
	rejectionReason: string | null;
	recordStatus: string;
	superseded: boolean;
}

export interface UploadApplicantDocumentRequest {
	docType: string;
	fileReference: string;
	fileName: string;
	mimeType?: string | null;
}

export type AssessmentOutcome = "PASS" | "FAIL" | "PENDING";

export interface AssessmentComponent {
	name: string;
	score: number | null;
	maxScore: number | null;
}

export interface AssessmentResponse {
	id: number;
	applicantId: number;
	assessedOn: string | null;
	totalScore: number | null;
	maxScore: number | null;
	outcome: AssessmentOutcome;
	remarks: string | null;
	assessedByUserId: number | null;
	components: AssessmentComponent[];
}

export interface UpsertAssessmentRequest {
	assessedOn?: string | null;
	totalScore?: number | null;
	maxScore?: number | null;
	outcome: AssessmentOutcome;
	remarks?: string | null;
	components?: AssessmentComponent[];
}

export interface RecordAdmissionFeeRequest {
	amount: number;
	mode: string;
	reference?: string | null;
	paidOn: string;
}

export interface VerificationItem {
	code: string;
	label: string;
	passed: boolean;
	detail: string | null;
}

export interface VerificationResponse {
	verified: boolean;
	verifiedAt: string | null;
	verifiedByUserId: number | null;
	notes: string | null;
	allPassed: boolean;
	items: VerificationItem[];
}

export function transitionApplicant(id: number, toStatus: string, reason?: string | null, notes?: string | null): Promise<AdmissionApplicantResponse> {
	return api.post<AdmissionApplicantResponse>(`/api/v1/applicants/${id}/transitions`, { toStatus, reason: reason || null, notes: notes || null });
}

export function getApplicantHistory(id: number): Promise<StageHistoryEntry[]> {
	return api.get<StageHistoryEntry[]>(`/api/v1/applicants/${id}/history`);
}

export function logApplicantFollowUp(id: number, request: LogFollowUpRequest): Promise<FollowUpResponse> {
	return api.post<FollowUpResponse>(`/api/v1/applicants/${id}/follow-ups`, request);
}

export function listApplicantFollowUps(id: number): Promise<FollowUpResponse[]> {
	return api.get<FollowUpResponse[]>(`/api/v1/applicants/${id}/follow-ups`);
}

export function listDueFollowUps(asOf?: string, ownerId?: number): Promise<AdmissionApplicantResponse[]> {
	const params = new URLSearchParams();
	if (asOf) params.set("asOf", asOf);
	if (ownerId !== undefined) params.set("ownerId", String(ownerId));
	const qs = params.toString();
	return api.get<AdmissionApplicantResponse[]>(`/api/v1/applicants/follow-ups/due${qs ? `?${qs}` : ""}`);
}

export function getWaitlist(gradeLevelId: number, academicYearId?: number): Promise<WaitlistResponse> {
	const params = new URLSearchParams({ gradeLevelId: String(gradeLevelId) });
	if (academicYearId !== undefined) params.set("academicYearId", String(academicYearId));
	return api.get<WaitlistResponse>(`/api/v1/applicants/waitlist?${params}`);
}

export function setWaitlistPosition(id: number, position: number): Promise<AdmissionApplicantResponse> {
	return api.patch<AdmissionApplicantResponse>(`/api/v1/applicants/${id}/waitlist-position`, { position });
}

export function uploadApplicantDocument(id: number, request: UploadApplicantDocumentRequest): Promise<ApplicantDocumentFile> {
	return api.post<ApplicantDocumentFile>(`/api/v1/applicants/${id}/documents`, request);
}

export function listApplicantDocumentFiles(id: number): Promise<ApplicantDocumentFile[]> {
	return api.get<ApplicantDocumentFile[]>(`/api/v1/applicants/${id}/documents/files`);
}

export function verifyApplicantDocument(id: number, docId: number, verificationStatus: "VERIFIED" | "REJECTED", reason?: string | null): Promise<ApplicantDocumentFile> {
	return api.patch<ApplicantDocumentFile>(`/api/v1/applicants/${id}/documents/${docId}/verify`, { verificationStatus, reason: reason || null });
}

export function saveApplicantAssessment(id: number, request: UpsertAssessmentRequest): Promise<AssessmentResponse> {
	return api.put<AssessmentResponse>(`/api/v1/applicants/${id}/assessment`, request);
}

export function getApplicantAssessment(id: number): Promise<AssessmentResponse> {
	return api.get<AssessmentResponse>(`/api/v1/applicants/${id}/assessment`);
}

export interface UpdateGuardianContactRequest {
	guardianName: string;
	guardianPhone: string;
	guardianEmail?: string | null;
}

export function updateApplicantGuardianContact(id: number, request: UpdateGuardianContactRequest): Promise<AdmissionApplicantResponse> {
	return api.put<AdmissionApplicantResponse>(`/api/v1/applicants/${id}/guardian-contact`, request);
}

export function recordApplicantAdmissionFee(id: number, request: RecordAdmissionFeeRequest): Promise<AdmissionApplicantResponse> {
	return api.put<AdmissionApplicantResponse>(`/api/v1/applicants/${id}/admission-fee`, request);
}

export function getApplicantVerification(id: number): Promise<VerificationResponse> {
	return api.get<VerificationResponse>(`/api/v1/applicants/${id}/verification`);
}

export function verifyApplicant(id: number, notes?: string | null): Promise<VerificationResponse> {
	return api.post<VerificationResponse>(`/api/v1/applicants/${id}/verify`, { notes: notes || null });
}

/** Admission fee noted on the applicant a student was admitted from; every field is null when none was recorded. */
export interface StudentAdmissionFeeRecord {
	amount: number | null;
	mode: string | null;
	reference: string | null;
	paidOn: string | null;
}

export function getStudentAdmissionFeeRecord(studentId: number): Promise<StudentAdmissionFeeRecord> {
	return api.get<StudentAdmissionFeeRecord>(`/api/v1/students/${studentId}/admission-fee-record`);
}
