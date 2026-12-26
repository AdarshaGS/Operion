import { api } from "./client";

export interface EnrollmentSummary {
	activeStudents: number;
	campuses: number;
}

export interface AttendanceSummary {
	present: number;
	absent: number;
	late: number;
	halfDay: number;
	marked: number;
	attendanceRatePercent: number;
}

export interface FeeSummary {
	totalInvoiced: number;
	totalCollected: number;
	collectionRatePercent: number;
	outstanding: number;
	overdueInvoices: number;
}

export interface StaffSummary {
	activeStaff: number;
	departments: number;
	designations: number;
}

export interface ExaminationSummary {
	activeExams: number;
}

export interface LibrarySummary {
	activeBooks: number;
	currentlyBorrowed: number;
	overdueBorrows: number;
}

export interface TransportSummary {
	activeVehicles: number;
	activeRoutes: number;
	studentsUsingTransport: number;
}

export interface InventorySummary {
	activeItems: number;
	categories: number;
	lowStockItems: number;
}

export interface CommunicationSummary {
	announcementsThisMonth: number;
}

export interface SalesSummary {
	totalToday: number;
	totalThisMonth: number;
}

export interface PurchaseSummary {
	openOrders: number;
}

export interface SetupChecklist {
	rolesConfigured: boolean;
	membersAdded: boolean;
	academicSetupConfigured: boolean;
	studentsAdded: boolean;
	feesConfigured: boolean;
	attendanceStarted: boolean;
	/** Flags below back the school-lifecycle card (SetupProgress); fee structure and attendance reuse feesConfigured / attendanceStarted. */
	institutionProfileConfigured: boolean;
	academicYearSet: boolean;
	classesAndSectionsCreated: boolean;
	subjectsMapped: boolean;
	admissionsCompleted: boolean;
	studentRecordsExist: boolean;
	examCreated: boolean;
	marksApproved: boolean;
	libraryStocked: boolean;
	academicYearClosed: boolean;
}

export interface DashboardPreferences {
	setupProgressDismissed: boolean;
	quickActionsDismissed: boolean;
}

export interface DashboardSummaryResponse {
	enrollment: EnrollmentSummary;
	/** Each module section is null when the caller holds none of that module's view permissions. */
	attendanceToday: AttendanceSummary | null;
	fees: FeeSummary | null;
	staff: StaffSummary | null;
	examinations: ExaminationSummary | null;
	library: LibrarySummary | null;
	transport: TransportSummary | null;
	inventory: InventorySummary | null;
	communication: CommunicationSummary | null;
	sales: SalesSummary | null;
	purchase: PurchaseSummary | null;
	setupChecklist: SetupChecklist;
	preferences: DashboardPreferences;
}

export function getDashboardSummary(): Promise<DashboardSummaryResponse> {
	return api.get<DashboardSummaryResponse>("/api/v1/dashboard/summary");
}

/** Permanent per-user dismissal (#backend DashboardController) - no undo endpoint by
 * design; re-showing the card is a future Settings > Learning affordance, not this one. */
export function dismissSetupProgress(): Promise<void> {
	return api.post<void>("/api/v1/dashboard/setup-progress/dismiss");
}

export interface AttendanceTrendPoint {
	date: string;
	marked: number;
	present: number;
	ratePercent: number;
}

export interface FeeCollectionPoint {
	/** Calendar month as "YYYY-MM". */
	month: string;
	collected: number;
	invoiced: number;
}

export interface ClassEnrollmentPoint {
	className: string;
	students: number;
}

export interface DashboardChartsResponse {
	attendanceTrend: AttendanceTrendPoint[];
	feeCollections: FeeCollectionPoint[];
	studentsByClass: ClassEnrollmentPoint[];
}

export function getDashboardCharts(scope: { campusId?: number | null; academicYearId?: number | null } = {}): Promise<DashboardChartsResponse> {
	const params = new URLSearchParams();
	if (scope.campusId) params.set("campusId", String(scope.campusId));
	if (scope.academicYearId) params.set("academicYearId", String(scope.academicYearId));
	const query = params.toString();
	return api.get<DashboardChartsResponse>(`/api/v1/dashboard/charts${query ? `?${query}` : ""}`);
}
