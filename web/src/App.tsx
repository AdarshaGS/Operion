import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { ClaimInvitePage } from "./auth/ClaimInvitePage";
import { ClaimStaffInvitePage } from "./auth/ClaimStaffInvitePage";
import { JobApplicationPage } from "./careers/JobApplicationPage";
import { EmailVerifyPage } from "./auth/EmailVerifyPage";
import { ForcePasswordChangePage } from "./auth/ForcePasswordChangePage";
import { ForgotPasswordPage } from "./auth/ForgotPasswordPage";
import { IndexRedirect } from "./auth/IndexRedirect";
import { LoginPage } from "./auth/LoginPage";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { ResetPasswordPage } from "./auth/ResetPasswordPage";
import { AdminOnlyRoute } from "./auth/AdminOnlyRoute";
import { AppLayout } from "./layout/AppLayout";
import { PublicAdmissionPage } from "./admissions/PublicAdmissionPage";
import { AcademicSetupPage } from "./modules/academics/AcademicSetupPage";
import { AcademicsPage } from "./modules/academics/AcademicsPage";
import { SchoolClassSectionsPage } from "./modules/academics/SchoolClassSectionsPage";
import { SectionDetailPage } from "./modules/academics/SectionDetailPage";
import { AttendancePage } from "./modules/attendance/AttendancePage";
import { ClassRegisterPage } from "./modules/attendance/ClassRegisterPage";
import { MarkAttendanceQuickPage } from "./modules/attendance/MarkAttendanceQuickPage";
import { CommunicationPage } from "./modules/communication/CommunicationPage";
import { ExamDetailPage } from "./modules/examinations/ExamDetailPage";
import { ExaminationsPage } from "./modules/examinations/ExaminationsPage";
import { YearResultsPage } from "./modules/examinations/YearResultsPage";
import { MarksEntryPage } from "./modules/examinations/MarksEntryPage";
import { ReportCardPrintPage } from "./modules/examinations/ReportCardPrintPage";
import { BulkCollectPage } from "./modules/fees/BulkCollectPage";
import { BulkReversePage } from "./modules/fees/BulkReversePage";
import { CollectFeePage } from "./modules/fees/CollectFeePage";
import { FeeCollectionPage } from "./modules/fees/FeeCollectionPage";
import { FeeDemandPage } from "./modules/fees/FeeDemandPage";
import { FeesSetupPage } from "./modules/fees/FeesSetupPage";
import { RecordPaymentPage } from "./modules/fees/RecordPaymentPage";
import { HrPage } from "./modules/hr/HrPage";
import { BulkSalaryRaisePage } from "./modules/payroll/BulkSalaryRaisePage";
import { BulkSalaryStructurePage } from "./modules/payroll/BulkSalaryStructurePage";
import { CloseLoanPage, LoanDetailPage, NewLoanPage } from "./modules/payroll/LoanPages";
import { PayrollReportsPanel } from "./modules/payroll/PayrollReportsPanel";
import { PayrollRunsPanel } from "./modules/payroll/PayrollRunsPanel";
import { SalaryComponentsPanel } from "./modules/payroll/SalaryComponentsPanel";
import { StaffLoansPanel } from "./modules/payroll/StaffLoansPanel";
import { StaffStatutoryPage } from "./modules/payroll/StaffStatutoryPage";
import { StatutoryPanel } from "./modules/payroll/StatutoryPanel";
import { PerformancePage } from "./modules/performance/PerformancePage";
import { AddGroupPage } from "./modules/performance/AddGroupPage";
import { StaffAppraisalPage } from "./modules/performance/StaffAppraisalPage";
import { PayrollRunDetailPage } from "./modules/payroll/PayrollRunDetailPage";
import { PayslipPage } from "./modules/payroll/PayslipPage";
import { StaffCreatePage } from "./modules/hr/StaffCreatePage";
import { StaffDetailPage } from "./modules/hr/StaffDetailPage";
import { ItemDetailPage } from "./modules/inventory/ItemDetailPage";
import { InventoryPage } from "./modules/inventory/InventoryPage";
import { BookDetailPage } from "./modules/library/BookDetailPage";
import { AllotStudentsPage } from "./modules/hostel/AllotStudentsPage";
import { HostelDetailPage } from "./modules/hostel/HostelDetailPage";
import { HostelPage } from "./modules/hostel/HostelPage";
import { RoomPage } from "./modules/hostel/RoomPage";
import { LibraryPage } from "./modules/library/LibraryPage";
import { HomeworkTrackingPage } from "./modules/learning/HomeworkTrackingPage";
import { LearningPage } from "./modules/learning/LearningPage";
import { ChildLearningPage } from "./portal/ChildLearningPage";
import { MessagingPage } from "./modules/messaging/MessagingPage";
import { PurchaseOrderDetailPage } from "./modules/purchase/PurchaseOrderDetailPage";
import { PurchasePage } from "./modules/purchase/PurchasePage";
import { ReportDetailPage } from "./modules/reporting/ReportDetailPage";
import { ReportsPage } from "./modules/reporting/ReportsPage";
import { CustomerHistoryPage } from "./modules/sales/CustomerHistoryPage";
import { SaleDetailPage } from "./modules/sales/SaleDetailPage";
import { SalesPage } from "./modules/sales/SalesPage";
import { MarketingPage } from "./marketing/MarketingPage";
import { AboutPage } from "./marketing/AboutPage";
import { ContactPage } from "./marketing/ContactPage";
import { DashboardPage } from "./modules/dashboard/DashboardPage";
import { StructureSetupPage } from "./modules/setup/StructureSetupPage";
import { GoLiveCheckPage } from "./modules/onboarding/GoLiveCheckPage";
import { ReviewSchoolSetupPage } from "./modules/onboarding/ReviewSchoolSetupPage";
import { ProfilePage } from "./modules/profile/ProfilePage";
// ProfilePage is also mounted at /portal/profile below - see PortalLayout's link.
import { SettingsPage } from "./modules/settings/SettingsPage";
import { SupportTicketDetailPage as OrgSupportTicketDetailPage } from "./modules/settings/SupportTicketDetailPage";
import { RaiseSupportTicketPage } from "./modules/settings/RaiseSupportTicketPage";
import { RoleEditorPage } from "./modules/settings/RoleEditorPage";
import { SettingsSectionPage } from "./modules/settings/SettingsSectionPage";
import { UserDetailPage } from "./modules/settings/UserDetailPage";
import { RouteDetailPage } from "./modules/transport/RouteDetailPage";
import { VehicleDetailPage } from "./modules/transport/VehicleDetailPage";
import { TransportPage } from "./modules/transport/TransportPage";
import { StudentCreatePage } from "./modules/students/StudentCreatePage";
import { StudentDetailPage } from "./modules/students/StudentDetailPage";
import { StudentPromotionPage } from "./modules/students/StudentPromotionPage";
import { CertificatesPage } from "./modules/certificates/CertificatesPage";
import { CertificateVerifyPage } from "./modules/certificates/CertificateVerifyPage";
import { StudentListPage } from "./modules/students/StudentListPage";
import { ActivityPage } from "./platform/ActivityPage";
import { LeadDetailPage } from "./platform/crm/LeadDetailPage";
import { LeadsPage } from "./platform/crm/LeadsPage";
import { DashboardPage as PlatformDashboardPage } from "./platform/DashboardPage";
import { ExpensesPage } from "./platform/finance/ExpensesPage";
import { PricingPage } from "./platform/pricing/PricingPage";
import { InvoicesPage } from "./platform/InvoicesPage";
import { PlatformInvoicePage } from "./platform/PlatformInvoicePage";
import { OrganisationDetailPage } from "./platform/OrganisationDetailPage";
import { OrganisationsPage } from "./platform/OrganisationsPage";
import { PaymentsPage } from "./platform/PaymentsPage";
import { PlansPage } from "./platform/PlansPage";
import { PlatformSettingsPage } from "./platform/PlatformSettingsPage";
import { PlatformConfigurationsPage } from "./platform/PlatformConfigurationsPage";
import { SubscriptionsPage } from "./platform/SubscriptionsPage";
import { EditSupportTicketPage } from "./platform/EditSupportTicketPage";
import { SupportTicketDetailPage } from "./platform/SupportTicketDetailPage";
import { SupportTicketsPage } from "./platform/SupportTicketsPage";
import { SystemHealthPage } from "./platform/SystemHealthPage";
import { UsagePage } from "./platform/UsagePage";
import { PlatformAuthProvider } from "./platform/auth/PlatformAuthContext";
import { PlatformLoginPage } from "./platform/auth/PlatformLoginPage";
import { PlatformProtectedRoute } from "./platform/auth/PlatformProtectedRoute";
import { PlatformLayout } from "./platform/layout/PlatformLayout";
import { PortalOnlyRoute } from "./portal/PortalOnlyRoute";
import { PortalLayout } from "./portal/PortalLayout";
import { PortalIndexRedirect } from "./portal/PortalIndexRedirect";
import { GuardianDashboardPage } from "./portal/GuardianDashboardPage";
import { TeacherDashboardPage } from "./portal/TeacherDashboardPage";
import { ChildTimetablePage, MyTimetablePage } from "./portal/MyTimetablePage";
import { MyPayslipPage, MyPayslipsPage } from "./portal/MyPayslipsPage";

/** Old bookmarks: /settings/users/:userId now lives at /settings/members/:userId. */
export function LegacySettingsUserRedirect() {
	const { userId } = useParams();
	return <Navigate to={`/settings/members/${userId ?? ""}`} replace />;
}

function App() {
	return (
		<AuthProvider>
			<PlatformAuthProvider>
				<Routes>
					<Route path="/welcome" element={<MarketingPage />} />
					<Route path="/about" element={<AboutPage />} />
					<Route path="/contact" element={<ContactPage />} />
					<Route path="/login" element={<LoginPage />} />
					<Route path="/claim-invite" element={<ClaimInvitePage />} />
					<Route path="/claim-staff-invite" element={<ClaimStaffInvitePage />} />
					<Route path="/apply/:orgSlug" element={<PublicAdmissionPage />} />
					<Route path="/verify/:orgSlug/:token" element={<CertificateVerifyPage />} />
					<Route path="/careers" element={<JobApplicationPage />} />
					<Route path="/forgot-password" element={<ForgotPasswordPage />} />
					<Route path="/reset-password" element={<ResetPasswordPage />} />
					<Route path="/verify-email" element={<EmailVerifyPage />} />
					<Route element={<ProtectedRoute />}>
						<Route path="/change-password" element={<ForcePasswordChangePage />} />
						<Route element={<PortalOnlyRoute />}>
							<Route element={<PortalLayout />}>
								<Route path="/portal" element={<PortalIndexRedirect />} />
								<Route path="/portal/guardian" element={<GuardianDashboardPage />} />
								<Route path="/portal/teacher" element={<TeacherDashboardPage />} />
								<Route path="/portal/teacher/timetable" element={<MyTimetablePage />} />
								<Route path="/portal/guardian/children/:studentId/timetable" element={<ChildTimetablePage />} />
								<Route path="/portal/teaching" element={<LearningPage />} />
								<Route path="/portal/teaching/homework/:homeworkId" element={<HomeworkTrackingPage />} />
								<Route path="/portal/guardian/children/:studentId/learning" element={<ChildLearningPage />} />
								<Route path="/portal/payslips" element={<MyPayslipsPage />} />
								<Route path="/portal/payslips/:payslipId" element={<MyPayslipPage />} />
								<Route path="/portal/profile" element={<ProfilePage />} />
							</Route>
						</Route>
						<Route element={<AdminOnlyRoute />}>
						<Route element={<AppLayout />}>
							<Route index element={<IndexRedirect />} />
							<Route path="/dashboard" element={<DashboardPage />} />
							<Route path="/students" element={<StudentListPage />} />
							<Route path="/students/new" element={<StudentCreatePage />} />
							<Route path="/students/promotion" element={<StudentPromotionPage />} />
							<Route path="/students/certificates" element={<CertificatesPage />} />
							<Route path="/students/:studentId" element={<StudentDetailPage />} />
							<Route path="/admissions" element={<Navigate to="/students?tab=admissions" replace />} />
							<Route path="/academics" element={<AcademicsPage />} />
							<Route path="/academics/setup" element={<AcademicSetupPage />} />
							<Route path="/academics/classes/:classId" element={<SchoolClassSectionsPage />} />
							<Route path="/academics/classes/:classId/sections/:sectionId" element={<SectionDetailPage />} />
							<Route path="/attendance" element={<AttendancePage />} />
							<Route path="/attendance/mark" element={<MarkAttendanceQuickPage />} />
							<Route path="/attendance/register/:sectionId" element={<ClassRegisterPage />} />
							<Route path="/fees" element={<FeeCollectionPage />} />
							<Route path="/fees/setup" element={<FeesSetupPage />} />
							<Route path="/fees/collect" element={<CollectFeePage />} />
							<Route path="/fees/collect-bulk" element={<BulkCollectPage />} />
							<Route path="/fees/refund-bulk" element={<BulkReversePage key="refund" action="refund" />} />
							<Route path="/fees/cancel-bulk" element={<BulkReversePage key="cancel" action="cancel" />} />
							<Route path="/fees/pay" element={<RecordPaymentPage />} />
							<Route path="/fees/demand" element={<FeeDemandPage />} />
							<Route path="/examinations" element={<ExaminationsPage />} />
							<Route path="/examinations/year-results" element={<YearResultsPage />} />
							<Route path="/examinations/exams/:examId" element={<ExamDetailPage />} />
							<Route path="/examinations/exams/:examId/schedules/:scheduleId" element={<MarksEntryPage />} />
							<Route path="/examinations/report-cards/:reportCardId/print" element={<ReportCardPrintPage />} />
							<Route path="/communication" element={<CommunicationPage />} />
							<Route path="/messaging" element={<MessagingPage />} />
							<Route path="/transport" element={<TransportPage />} />
							<Route path="/transport/routes/:routeId" element={<RouteDetailPage />} />
							<Route path="/transport/vehicles/:vehicleId" element={<VehicleDetailPage />} />
							<Route path="/hostel" element={<HostelPage />} />
							<Route path="/hostel/:id" element={<HostelDetailPage />} />
							<Route path="/hostel/:id/allot" element={<AllotStudentsPage />} />
							<Route path="/hostel/:id/rooms" element={<RoomPage />} />
							<Route path="/library" element={<LibraryPage />} />
							<Route path="/learning" element={<LearningPage />} />
							<Route path="/learning/homework/:homeworkId" element={<HomeworkTrackingPage />} />
							<Route path="/library/books/:bookId" element={<BookDetailPage />} />
							<Route path="/inventory" element={<InventoryPage />} />
							<Route path="/inventory/items/:itemId" element={<ItemDetailPage />} />
							<Route path="/purchase" element={<PurchasePage />} />
							<Route path="/purchase/orders/:orderId" element={<PurchaseOrderDetailPage />} />
							<Route path="/reports" element={<ReportsPage />} />
							<Route path="/reports/:reportId" element={<ReportDetailPage />} />
							<Route path="/sales" element={<SalesPage />} />
							<Route path="/sales/:saleId" element={<SaleDetailPage />} />
							<Route path="/sales/customers/:customerId" element={<CustomerHistoryPage />} />
							<Route path="/hr" element={<HrPage />} />
							<Route path="/hr/staff/new" element={<StaffCreatePage />} />
							<Route path="/hr/staff/:staffProfileId" element={<StaffDetailPage />} />
							<Route path="/payroll" element={<PayrollRunsPanel />} />
							<Route path="/payroll/components" element={<SalaryComponentsPanel />} />
							<Route path="/payroll/loans" element={<StaffLoansPanel />} />
							<Route path="/payroll/loans/new" element={<NewLoanPage />} />
							<Route path="/payroll/loans/:loanId" element={<LoanDetailPage />} />
							<Route path="/payroll/loans/:loanId/close" element={<CloseLoanPage />} />
							<Route path="/payroll/statutory" element={<StatutoryPanel />} />
							<Route path="/payroll/statutory/staff/new" element={<StaffStatutoryPage />} />
							<Route path="/payroll/statutory/staff/:staffProfileId" element={<StaffStatutoryPage />} />
							<Route path="/payroll/reports" element={<PayrollReportsPanel />} />
							<Route path="/payroll/salary-setup" element={<BulkSalaryStructurePage />} />
							<Route path="/payroll/raise-salaries" element={<BulkSalaryRaisePage />} />
							<Route path="/performance" element={<PerformancePage />} />
							<Route path="/performance/groups/new" element={<AddGroupPage />} />
							<Route path="/performance/staff/:personId" element={<StaffAppraisalPage />} />
							<Route path="/payroll/runs/:runId" element={<PayrollRunDetailPage />} />
							<Route path="/payroll/payslips/:payslipId" element={<PayslipPage />} />
							<Route path="/members" element={<Navigate to="/settings/members" replace />} />
							<Route path="/members/new" element={<Navigate to="/hr/staff/new" replace />} />
							<Route path="/members/invite" element={<Navigate to="/hr/staff/new" replace />} />
							<Route path="/members/:userId" element={<UserDetailPage />} />
							<Route path="/setup/structure" element={<StructureSetupPage />} />
							<Route path="/setup/review" element={<ReviewSchoolSetupPage />} />
							<Route path="/setup/go-live" element={<GoLiveCheckPage />} />
							<Route path="/profile" element={<ProfilePage />} />
							<Route path="/settings" element={<SettingsPage />} />
							<Route path="/settings/members/:userId" element={<UserDetailPage />} />
							<Route path="/settings/users" element={<Navigate to="/settings/members" replace />} />
							<Route path="/settings/users/:userId" element={<LegacySettingsUserRedirect />} />
							<Route path="/settings/support/new" element={<RaiseSupportTicketPage />} />
							<Route path="/settings/support/:ticketId/edit" element={<RaiseSupportTicketPage />} />
							<Route path="/settings/support/:ticketId" element={<OrgSupportTicketDetailPage />} />
							<Route path="/settings/roles/new" element={<RoleEditorPage />} />
							<Route path="/settings/roles/:roleId/permissions" element={<RoleEditorPage />} />
							<Route path="/settings/:section" element={<SettingsSectionPage />} />
						</Route>
						</Route>
					</Route>
					<Route path="/platform/login" element={<PlatformLoginPage />} />
					<Route element={<PlatformProtectedRoute />}>
						<Route element={<PlatformLayout />}>
							<Route path="/platform" element={<Navigate to="/platform/dashboard" replace />} />
							<Route path="/platform/dashboard" element={<PlatformDashboardPage />} />
							<Route path="/platform/organisations" element={<OrganisationsPage />} />
							<Route path="/platform/organisations/:organisationId" element={<OrganisationDetailPage />} />
							<Route path="/platform/crm/leads" element={<LeadsPage />} />
							<Route path="/platform/crm/leads/:leadId" element={<LeadDetailPage />} />
							<Route path="/platform/finance/expenses" element={<ExpensesPage />} />
							<Route path="/platform/pricing" element={<PricingPage />} />
							<Route path="/platform/plans" element={<PlansPage />} />
							<Route path="/platform/pricing-model" element={<Navigate to="/platform/pricing" replace />} />
							<Route path="/platform/subscriptions" element={<SubscriptionsPage />} />
							<Route path="/platform/invoices" element={<InvoicesPage />} />
							<Route path="/platform/invoices/:invoiceId" element={<PlatformInvoicePage />} />
							<Route path="/platform/payments" element={<PaymentsPage />} />
							<Route path="/platform/activity" element={<ActivityPage />} />
							<Route path="/platform/usage" element={<UsagePage />} />
							<Route path="/platform/system-health" element={<SystemHealthPage />} />
							<Route path="/platform/support" element={<SupportTicketsPage />} />
							<Route path="/platform/support/:ticketId/edit" element={<EditSupportTicketPage />} />
							<Route path="/platform/support/:ticketId" element={<SupportTicketDetailPage />} />
							<Route path="/platform/settings" element={<PlatformSettingsPage />} />
							<Route path="/platform/configurations" element={<PlatformConfigurationsPage />} />
						</Route>
					</Route>
					<Route path="*" element={<Navigate to="/" replace />} />
				</Routes>
			</PlatformAuthProvider>
		</AuthProvider>
	);
}

export default App;
