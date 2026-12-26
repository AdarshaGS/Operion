/** Backend ApplicantStatus values -> the labels/filters the Admissions queue shows.
 * Enquiry, Application, Assessment, Offered, Waitlisted, Approved=CONVERTED, Rejected, Withdrawn. */
export type ApplicantStatusCode =
	| "ENQUIRY"
	| "APPLICATION"
	| "ASSESSMENT"
	| "OFFERED"
	| "WAITLISTED"
	| "CONVERTED"
	| "REJECTED"
	| "WITHDRAWN";
export type StatusFilter = "ALL" | ApplicantStatusCode;

export const STATUS_FILTERS: StatusFilter[] = ["ALL", "ENQUIRY", "APPLICATION", "ASSESSMENT", "OFFERED", "WAITLISTED", "CONVERTED", "REJECTED", "WITHDRAWN"];

const LABELS: Record<StatusFilter, string> = {
	ALL: "All",
	ENQUIRY: "Enquiry",
	APPLICATION: "Application",
	ASSESSMENT: "Assessment",
	OFFERED: "Offered",
	WAITLISTED: "Waitlisted",
	CONVERTED: "Approved",
	REJECTED: "Rejected",
	WITHDRAWN: "Withdrawn",
};

const COLORS: Record<StatusFilter, "default" | "info" | "warning" | "success" | "error"> = {
	ALL: "default",
	ENQUIRY: "info",
	APPLICATION: "warning",
	ASSESSMENT: "warning",
	OFFERED: "info",
	WAITLISTED: "default",
	CONVERTED: "success",
	REJECTED: "error",
	WITHDRAWN: "default",
};

export function statusLabel(status: string): string {
	return LABELS[status as StatusFilter] ?? status;
}

export function statusColor(status: string): "default" | "info" | "warning" | "success" | "error" {
	return COLORS[status as StatusFilter] ?? "default";
}

/** Mirrors the backend ApplicantStatus.allowedNext() table. OFFERED -> CONVERTED is not a generic move: it is the Admit (convert) action. */
const NEXT_STAGES: Record<ApplicantStatusCode, ApplicantStatusCode[]> = {
	ENQUIRY: ["APPLICATION", "WAITLISTED", "REJECTED", "WITHDRAWN"],
	APPLICATION: ["ASSESSMENT", "OFFERED", "WAITLISTED", "REJECTED", "WITHDRAWN"],
	ASSESSMENT: ["OFFERED", "WAITLISTED", "REJECTED", "WITHDRAWN"],
	OFFERED: ["WAITLISTED", "REJECTED", "WITHDRAWN"],
	WAITLISTED: ["OFFERED", "REJECTED", "WITHDRAWN"],
	CONVERTED: [],
	REJECTED: [],
	WITHDRAWN: [],
};

export function allowedNextStages(status: string): ApplicantStatusCode[] {
	return NEXT_STAGES[status as ApplicantStatusCode] ?? [];
}

/** Moves that end the application and so ask for a reason. */
export function stageNeedsReason(to: string): boolean {
	return to === "REJECTED" || to === "WITHDRAWN";
}

const CHANNEL_LABELS: Record<string, string> = { CALL: "Call", VISIT: "Visit", EMAIL: "Email", SMS: "SMS", OTHER: "Other" };
export const FOLLOW_UP_CHANNELS = ["CALL", "VISIT", "EMAIL", "SMS", "OTHER"] as const;
export function channelLabel(channel: string): string {
	return CHANNEL_LABELS[channel] ?? channel;
}

const OUTCOME_LABELS: Record<string, string> = { PASS: "Passed", FAIL: "Failed", PENDING: "Pending" };
export const ASSESSMENT_OUTCOMES = ["PENDING", "PASS", "FAIL"] as const;
export function outcomeLabel(outcome: string): string {
	return OUTCOME_LABELS[outcome] ?? outcome;
}

const VERIFICATION_LABELS: Record<string, string> = { PENDING: "Awaiting verification", VERIFIED: "Verified", REJECTED: "Rejected" };
export function verificationLabel(status: string): string {
	return VERIFICATION_LABELS[status] ?? status;
}

export const DOC_TYPES = ["BIRTH_CERTIFICATE", "PREVIOUS_MARKSHEET", "TRANSFER_CERTIFICATE", "ADDRESS_PROOF", "PHOTO"] as const;

const DOC_LABELS: Record<string, string> = {
	BIRTH_CERTIFICATE: "Birth certificate",
	PREVIOUS_MARKSHEET: "Previous marksheet",
	TRANSFER_CERTIFICATE: "Transfer certificate",
	ADDRESS_PROOF: "Address proof",
	PHOTO: "Photo",
};

export function docLabel(docType: string): string {
	return DOC_LABELS[docType] ?? docType;
}

/** Public form URL for an org slug. */
export function publicFormUrl(origin: string, slug: string): string {
	return `${origin}/apply/${encodeURIComponent(slug.trim())}`;
}
