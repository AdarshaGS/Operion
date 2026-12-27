import { api } from "./client";

export type KpiUnit = "PERCENT" | "PER_30_DAYS";

export interface KpiMetricConfig {
	metric: string;
	label: string;
	description: string;
	unit: KpiUnit;
	/** OUTCOME metrics are scored against the teacher's previous period, not a target. */
	kind: "STANDARD" | "OUTCOME";
	usesDays: boolean;
	maxTarget: number;
	enabled: boolean;
	weight: number;
	target: number;
	days: number | null;
}

export interface ScorecardCell {
	metric: string;
	/** Null when the teacher has no records for this metric in the period - "no data", not 0. */
	value: number | null;
	sample: number;
	score: number | null;
	/** Previous period's value; only outcome metrics carry it. */
	previous: number | null;
}

export interface ScorecardTeacher {
	personId: number;
	name: string;
	groupId: number | null;
	groupName: string;
	overallScore: number | null;
	/** One cell per metric of the person's group, in the group's order. */
	cells: ScorecardCell[];
}

/** The metrics one group is scored on; only the enabled ones. */
export interface ScorecardGroup {
	groupId: number | null;
	groupName: string;
	metrics: KpiMetricConfig[];
}

export interface Scorecard {
	from: string;
	to: string;
	/** Only groups that have at least one listed person. */
	groups: ScorecardGroup[];
	teachers: ScorecardTeacher[];
}

/** The rules of one group, as live settings or as frozen when a cycle closed. */
export interface GroupRules {
	minScore: number;
	minMetrics: number;
	requireManagerRating: boolean;
	raisePercent: number | null;
}

export interface OverviewGroup extends GroupRules {
	id: number | null;
	name: string;
}

export interface GroupDesignation {
	id: number;
	name: string;
}

export interface AppraisalGroup extends GroupRules {
	id: number;
	name: string;
	isDefault: boolean;
	designations: GroupDesignation[];
	/** All metrics, enabled or not. */
	metrics: KpiMetricConfig[];
	staffCount: number;
}

export interface GroupInput extends GroupRules {
	name: string;
	designationIds: number[];
	metrics: KpiMetricInput[];
}

export interface AppraisalCycle {
	id: number;
	name: string;
	startDate: string;
	endDate: string;
	status: "OPEN" | "CLOSED";
}

export type FeedbackSource = "SELF" | "MANAGER" | "PEER";
export type GoalStatus = "OPEN" | "ACHIEVED" | "PARTLY_ACHIEVED" | "MISSED";

export interface Feedback {
	id: number;
	source: FeedbackSource;
	rating: number;
	comment: string | null;
	/** Hidden (null) for peer ratings a teacher looks at. */
	reviewerName: string | null;
	/** True for the rating the viewer gave themself, so a form can open pre-filled with it. */
	mine: boolean;
	updatedAt: string | null;
}

export interface Goal {
	id: number;
	title: string;
	description: string | null;
	status: GoalStatus;
	updatedAt: string | null;
}

/**
 * Review progress for one teacher in one cycle. The cycle model has no draft/approve stages, so this is derived:
 * completed = a MANAGER rating exists; final = the cycle is closed.
 */
export type ReviewStatus = "PENDING" | "REVIEWED" | "FINALIZED" | "NOT_REVIEWED";

/** Identity and presence block of an administrator's view of one appraisal. Absent in a teacher's own view. */
export interface StaffInfo {
	name: string;
	employeeCode: string | null;
	designation: string | null;
	department: string | null;
	presencePercent: number | null;
	presenceSample: number;
	presenceTarget: number | null;
	reviewStatus: ReviewStatus;
	managerRating: number | null;
	groupName: string | null;
	/** Null when the closed cycle did not record eligibility. */
	eligible: boolean | null;
	reasons: string[];
	/** Whether the caller may give the MANAGER rating for this person (reporting manager or Owner). */
	canRateAsManager: boolean;
	reportingManagerName: string | null;
	staffProfileId: number | null;
	/** When the person confirmed they have seen their result; null until then. */
	acknowledgedAt: string | null;
}

export interface Appraisal {
	cycle: AppraisalCycle;
	scorecard: Scorecard;
	feedback: Feedback[];
	goals: Goal[];
	staff: StaffInfo | null;
	/** Set on the staff member's own view; administrators read staff.acknowledgedAt. */
	acknowledgedAt?: string | null;
}

export interface StaffRow {
	personId: number;
	name: string;
	employeeCode: string | null;
	designation: string | null;
	department: string | null;
	presencePercent: number | null;
	overallScore: number | null;
	reviewStatus: ReviewStatus;
	managerRating: number | null;
	selfAppraisalSubmitted: boolean;
	goalCount: number;
	goalsAchieved: number;
	lastUpdated: string | null;
	groupId: number | null;
	groupName: string;
	scoredMetrics: number;
	/** Null when a closed cycle did not record eligibility. */
	eligible: boolean | null;
	reasons: string[];
	/** Set by the server only: highest score among the eligible people of the same group. */
	topPerformer: boolean;
}

export interface OverviewSummary {
	totalStaff: number;
	pending: number;
	completed: number;
	/** Over completed reviews that have a score; null when there is none. */
	averageScore: number | null;
	scoredCount: number;
	averageManagerRating: number | null;
	eligible: number;
}

export interface DepartmentScore {
	department: string;
	staff: number;
	scored: number;
	averageScore: number | null;
}

export interface GoalStats {
	total: number;
	open: number;
	achieved: number;
	partlyAchieved: number;
	missed: number;
}

export interface PresencePoint {
	month: string;
	presencePercent: number;
	sample: number;
}

export interface Insights {
	departments: DepartmentScore[];
	/** Index 0 is rating 1; manager ratings only. */
	managerRatingCounts: number[];
	goals: GoalStats;
	presenceTrend: PresencePoint[];
}

export interface CycleOverview {
	cycle: AppraisalCycle;
	metricsConfigured: boolean;
	presenceTarget: number | null;
	/** Only groups that have listed people. */
	groups: OverviewGroup[];
	summary: OverviewSummary;
	staff: StaffRow[];
	insights: Insights;
}

export interface CycleSummary {
	cycle: AppraisalCycle;
	staffCount: number;
	completed: number;
	pending: number;
	/** Staff in all campuses who still need a manager rating before the cycle can be closed. */
	blockingClose: number;
}

export interface FeedbackInput {
	source?: FeedbackSource;
	rating: number;
	comment: string;
}

export interface KpiMetricInput {
	metric: string;
	enabled: boolean;
	weight: number;
	target: number;
	days: number | null;
}

export interface AppraisalRaiseApplied {
	oldBasic: number;
	newBasic: number;
	effectiveFrom: string;
	appliedAt: string;
	overrideReason: string | null;
}

/** One person's raise for a cycle. A blockedReason means nobody can give it; eligible false or null means only the Owner can, with a reason. */
export interface RaiseCandidate {
	personId: number;
	name: string;
	employeeCode: string | null;
	designation: string | null;
	groupName: string;
	managerRating: number | null;
	eligible: boolean | null;
	reasons: string[];
	blockedReason: string | null;
	callerIsOwner: boolean;
	raisePercent: number | null;
	currentBasic: number | null;
	currentEffectiveFrom: string | null;
	applied: AppraisalRaiseApplied | null;
}

export interface RaiseCandidates {
	closed: boolean;
	callerIsOwner: boolean;
	candidates: RaiseCandidate[];
}

export interface AppraisalRaiseRow {
	personId: number;
	currentBasic: number;
	newBasic: number;
	overrideReason?: string;
}

export interface ApplyRaisesRequest {
	cycleId: number;
	effectiveFrom: string;
	payArrears: boolean;
	raises: AppraisalRaiseRow[];
}

export interface RaisesApplied {
	applied: number;
}

const BASE = "/api/v1/performance";

function campusQuery(campusId: number | null | undefined, first = true): string {
	return campusId == null ? "" : `${first ? "?" : "&"}campusId=${campusId}`;
}

export function listGroups(campusId?: number | null): Promise<AppraisalGroup[]> {
	return api.get<AppraisalGroup[]>(`${BASE}/groups${campusQuery(campusId)}`);
}

export function createGroup(request: GroupInput): Promise<AppraisalGroup> {
	return api.post<AppraisalGroup>(`${BASE}/groups`, request);
}

export function updateGroup(id: number, request: GroupInput): Promise<AppraisalGroup> {
	return api.put<AppraisalGroup>(`${BASE}/groups/${id}`, request);
}

export function deleteGroup(id: number): Promise<void> {
	return api.delete<void>(`${BASE}/groups/${id}`);
}

export function getScorecard(from: string, to: string, campusId?: number | null): Promise<Scorecard> {
	return api.get<Scorecard>(`${BASE}/scorecard?from=${from}&to=${to}${campusQuery(campusId, false)}`);
}

export function listCycles(): Promise<AppraisalCycle[]> {
	return api.get<AppraisalCycle[]>(`${BASE}/cycles`);
}

export function createCycle(request: { name: string; startDate: string; endDate: string }): Promise<AppraisalCycle> {
	return api.post<AppraisalCycle>(`${BASE}/cycles`, request);
}

export function closeCycle(cycleId: number): Promise<AppraisalCycle> {
	return api.post<AppraisalCycle>(`${BASE}/cycles/${cycleId}/close`);
}

export function listCycleSummaries(campusId?: number | null): Promise<CycleSummary[]> {
	return api.get<CycleSummary[]>(`${BASE}/cycles/summaries${campusQuery(campusId)}`);
}

export function getCycleOverview(cycleId: number, campusId?: number | null): Promise<CycleOverview> {
	return api.get<CycleOverview>(`${BASE}/cycles/${cycleId}/overview${campusQuery(campusId)}`);
}

export function getAppraisal(cycleId: number, personId: number): Promise<Appraisal> {
	return api.get<Appraisal>(`${BASE}/cycles/${cycleId}/teachers/${personId}`);
}

export function giveFeedback(cycleId: number, personId: number, request: FeedbackInput): Promise<Feedback> {
	return api.post<Feedback>(`${BASE}/cycles/${cycleId}/teachers/${personId}/feedback`, request);
}

export function addGoal(cycleId: number, personId: number, title: string, description: string): Promise<Goal> {
	return api.post<Goal>(`${BASE}/cycles/${cycleId}/teachers/${personId}/goals`, { title, description });
}

export function updateGoal(goal: Goal, patch: { title?: string; description?: string | null; status?: GoalStatus }): Promise<Goal> {
	return api.put<Goal>(`${BASE}/goals/${goal.id}`, {
		title: patch.title ?? goal.title,
		description: patch.description === undefined ? goal.description : patch.description,
		status: patch.status ?? goal.status,
	});
}

export function getMyScorecard(from: string, to: string): Promise<Scorecard> {
	return api.get<Scorecard>(`${BASE}/me/scorecard?from=${from}&to=${to}`);
}

export function listMyCycles(): Promise<AppraisalCycle[]> {
	return api.get<AppraisalCycle[]>(`${BASE}/me/cycles`);
}

export function getMyAppraisal(cycleId: number): Promise<Appraisal> {
	return api.get<Appraisal>(`${BASE}/me/cycles/${cycleId}`);
}

export function submitSelfAppraisal(cycleId: number, request: FeedbackInput): Promise<Feedback> {
	return api.post<Feedback>(`${BASE}/me/cycles/${cycleId}/self-appraisal`, request);
}

export function addMyGoal(cycleId: number, title: string, description: string): Promise<Goal> {
	return api.post<Goal>(`${BASE}/me/cycles/${cycleId}/goals`, { title, description });
}

/** The person confirms they have seen their result of a closed cycle. */
export function acknowledgeMyAppraisal(cycleId: number): Promise<void> {
	return api.post<void>(`${BASE}/me/cycles/${cycleId}/acknowledge`);
}

const RAISES = "/api/v1/payroll/appraisal-raises";

export function getAppraisalRaise(cycleId: number, personId: number): Promise<RaiseCandidate> {
	return api.get<RaiseCandidate>(`${RAISES}?cycleId=${cycleId}&personId=${personId}`);
}

export function listAppraisalRaiseCandidates(cycleId: number, campusId?: number | null): Promise<RaiseCandidates> {
	return api.get<RaiseCandidates>(`${RAISES}/candidates?cycleId=${cycleId}${campusQuery(campusId, false)}`);
}

/** All or nothing: on any problem the server saves nothing and answers with a message listing them. */
export function applyAppraisalRaises(request: ApplyRaisesRequest): Promise<RaisesApplied> {
	return api.post<RaisesApplied>(RAISES, request);
}
