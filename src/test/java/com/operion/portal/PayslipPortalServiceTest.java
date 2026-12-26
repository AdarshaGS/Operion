package com.operion.portal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import com.operion.academic.TeacherAssignmentRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembership;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.Role;
import com.operion.authorization.RoleRepository;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.hr.EmploymentType;
import com.operion.hr.StaffProfile;
import com.operion.hr.StaffProfileRepository;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.identity.User;
import com.operion.identity.UserRepository;
import com.operion.organisation.Designation;
import com.operion.organisation.DesignationRepository;
import com.operion.organisation.Organisation;
import com.operion.configuration.GlobalConfigurationRepository;
import com.operion.configuration.GlobalConfigurationService;
import com.operion.organisation.OrganisationRepository;
import com.operion.payroll.PayrollRun;
import com.operion.payroll.PayrollRunRepository;
import com.operion.payroll.PayrollService;
import com.operion.payroll.Payslip;
import com.operion.document.DocumentBranding;
import com.operion.document.DocumentBrandingService;
import com.operion.document.pdf.DocumentHtmlRenderer;
import com.operion.document.pdf.OpenHtmlToPdfRenderer;
import com.operion.payroll.PayslipLineRepository;
import com.operion.payroll.PayslipPdfService;
import java.util.Optional;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import com.operion.payroll.PayslipRepository;
import com.operion.payroll.SalaryComponentRepository;
import com.operion.payroll.SalaryService;
import com.operion.payroll.SalaryStructureLineRepository;
import com.operion.payroll.SalaryStructureRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionInterceptor;
import tools.jackson.databind.ObjectMapper;

/** Staff can only see their own finalized payslips through the portal. */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PayslipPortalServiceTest {

	@Autowired private SalaryComponentRepository componentRepository;
	@Autowired private SalaryStructureRepository structureRepository;
	@Autowired private SalaryStructureLineRepository structureLineRepository;
	@Autowired private PayrollRunRepository runRepository;
	@Autowired private PayslipRepository payslipRepository;
	@Autowired private PayslipLineRepository payslipLineRepository;
	@Autowired private TeacherAssignmentRepository teacherAssignmentRepository;
	@Autowired private AuditLogRepository auditLogRepository;
	@Autowired private OrganisationRepository organisationRepository;
	@Autowired private PersonRepository personRepository;
	@Autowired private DesignationRepository designationRepository;
	@Autowired private StaffProfileRepository staffProfileRepository;
	@Autowired private OrganisationMembershipRepository membershipRepository;
	@Autowired private RoleRepository roleRepository;
	@Autowired private UserRepository userRepository;
	@Autowired private GlobalConfigurationRepository globalConfigurationRepository;
	@Autowired private com.operion.payroll.StaffLoanRepository staffLoanRepository;
	@Autowired private com.operion.payroll.StaffLoanRecoveryRepository staffLoanRecoveryRepository;
	@Autowired private com.operion.payroll.PayrollStatutorySettingsRepository statutorySettingsRepository;
	@Autowired private com.operion.payroll.PtSlabRepository ptSlabRepository;
	@Autowired private com.operion.payroll.TdsSettingsRepository tdsSettingsRepository;
	@Autowired private com.operion.payroll.TdsSlabRepository tdsSlabRepository;
	@Autowired private com.operion.payroll.StaffStatutoryDetailRepository staffStatutoryDetailRepository;
	@Autowired private PlatformTransactionManager transactionManager;

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private StaffProfile staff(String first, String code, Designation designation) {
		return staffProfileRepository.save(new StaffProfile(personRepository.save(new Person(first, "Staff")), null, code,
				designation, null, LocalDate.of(2025, 6, 1), EmploymentType.PERMANENT));
	}

	/** PayrollService's run-lifecycle methods take a pessimistic lock, which needs a transaction; wrap the
	 * hand-built service the way Spring does in the running app. */
	private <T> T transactional(T service) {
		ProxyFactory proxyFactory = new ProxyFactory(service);
		proxyFactory.setProxyTargetClass(true);
		proxyFactory.addAdvice(new TransactionInterceptor(transactionManager, new AnnotationTransactionAttributeSource()));
		@SuppressWarnings("unchecked")
		T proxy = (T) proxyFactory.getProxy();
		return proxy;
	}

	@Test
	void staffSeeOnlyTheirOwnFinalizedPayslips() {
		Organisation organisation = organisationRepository
				.save(new Organisation("Test School", "Test School Trust", "payslip-portal-" + System.nanoTime()));
		TenantContext.set(organisation.getId(), null);
		AuditLogService audit = new AuditLogService(auditLogRepository, new ObjectMapper());
		SalaryService salaryService = new SalaryService(componentRepository, structureRepository,
				structureLineRepository, audit, payslipRepository, workingDays());
		PayrollService payrollService = transactional(new PayrollService(runRepository, payslipRepository,
				payslipLineRepository, staffProfileRepository, teacherAssignmentRepository, salaryService, audit,
				new GlobalConfigurationService(globalConfigurationRepository, audit), workingDays(), noUnpaidDays(),
				new com.operion.payroll.StaffLoanService(staffLoanRepository, staffLoanRecoveryRepository, audit, workingDays()),
				new com.operion.payroll.StatutorySettingsService(statutorySettingsRepository, ptSlabRepository, audit),
				new com.operion.payroll.StaffStatutoryDetailService(staffStatutoryDetailRepository, audit),
				new com.operion.payroll.TdsService(tdsSettingsRepository, tdsSlabRepository, payslipRepository, payslipLineRepository,
						new com.operion.payroll.StaffStatutoryDetailService(staffStatutoryDetailRepository, audit), audit)));
		DocumentBrandingService branding = mock(DocumentBrandingService.class);
		when(branding.current()).thenReturn(new DocumentBranding("Test School", null, null, null, null, null, null, "INR"));
		when(branding.imageDataUri(null)).thenReturn(Optional.empty());
		PayslipPdfService pdfService = new PayslipPdfService(payrollService, branding, new DocumentHtmlRenderer(),
				new OpenHtmlToPdfRenderer());
		PayslipPortalService portalService = new PayslipPortalService(membershipRepository, staffProfileRepository,
				payslipRepository, payrollService, pdfService);

		Designation designation = designationRepository.save(new Designation("Teacher"));
		StaffProfile meera = staff("Meera", "EMP-1", designation);
		StaffProfile other = staff("Other", "EMP-2", designation);
		salaryService.createStructure(meera, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(20000), List.of());
		salaryService.createStructure(other, LocalDate.of(2025, 6, 1), BigDecimal.valueOf(25000), List.of());

		User user = userRepository.save(new User("meera-" + System.nanoTime() + "@example.com", null, "hash"));
		Role role = roleRepository.save(new Role("Staff", "portal access", false, false, true));
		membershipRepository.save(new OrganisationMembership(user, meera.getPerson(), role, null));

		PayrollRun draft = payrollService.generate(YearMonth.of(2026, 3));
		assertThat(portalService.payslipsFor(user.getId())).isEmpty();
		Payslip draftSlip = payrollService.payslipsOf(draft).stream()
				.filter(slip -> slip.getEmployeeCode().equals("EMP-1")).findFirst().orElseThrow();
		assertThatThrownBy(() -> portalService.pdfFor(user.getId(), draftSlip.getId()))
				.isInstanceOf(AuthorizationDeniedException.class);

		submitAndApprove(organisation.getId(), payrollService, draft);
		List<Payslip> own = portalService.payslipsFor(user.getId());
		assertThat(own).hasSize(1);
		assertThat(own.get(0).getNetPay()).isEqualByComparingTo("20000.00");
		assertThat(portalService.payslipFor(user.getId(), own.get(0).getId()).getEmployeeCode()).isEqualTo("EMP-1");

		PayslipPdfService.PdfDocument pdf = portalService.pdfFor(user.getId(), own.get(0).getId());
		assertThat(new String(pdf.bytes(), 0, 4)).isEqualTo("%PDF");
		assertThat(pdf.fileName()).isEqualTo("payslip-EMP-1-2026-03");

		Payslip othersSlip = payrollService.payslipsOf(draft).stream()
				.filter(slip -> slip.getEmployeeCode().equals("EMP-2")).findFirst().orElseThrow();
		assertThatThrownBy(() -> portalService.payslipFor(user.getId(), othersSlip.getId()))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> portalService.pdfFor(user.getId(), othersSlip.getId()))
				.isInstanceOf(AuthorizationDeniedException.class);

		// Once a correction supersedes the run, the old payslip is no longer visible.
		PayrollRun correction = payrollService.startCorrection(draft);
		submitAndApprove(organisation.getId(), payrollService, correction);
		assertThatThrownBy(() -> portalService.payslipFor(user.getId(), own.get(0).getId()))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThatThrownBy(() -> portalService.pdfFor(user.getId(), own.get(0).getId()))
				.isInstanceOf(AuthorizationDeniedException.class);
		assertThat(portalService.payslipsFor(user.getId())).hasSize(1);
	}

	/** The review step: one user submits, a different one approves. */
	private static void submitAndApprove(Long organisationId, PayrollService payrollService, PayrollRun run) {
		TenantContext.set(organisationId, 1L);
		payrollService.submit(run);
		TenantContext.set(organisationId, 2L);
		payrollService.approve(run, null);
		TenantContext.set(organisationId, null);
	}

	private static com.operion.payroll.UnpaidDaysCalculator noUnpaidDays() {
		com.operion.payroll.UnpaidDaysCalculator calculator = mock(com.operion.payroll.UnpaidDaysCalculator.class);
		when(calculator.unpaidDays(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
				org.mockito.ArgumentMatchers.any())).thenReturn(new java.math.BigDecimal("0.0"));
		return calculator;
	}

	private static com.operion.calendar.WorkingDayService workingDays() {
		com.operion.calendar.WorkingDayService workingDays = org.mockito.Mockito.mock(com.operion.calendar.WorkingDayService.class);
		org.mockito.Mockito.when(workingDays.today()).thenReturn(java.time.LocalDate.now());
		return workingDays;
	}
}
