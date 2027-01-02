package com.operion.finance;

import com.operion.common.InvalidRequestException;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.academic.GradeLevel;
import com.operion.academic.GradeLevelRepository;
import com.operion.academic.Section;
import com.operion.academic.SectionRepository;
import com.operion.academic.SchoolClass;
import com.operion.academic.SchoolClassRepository;
import com.operion.common.JpaConfig;
import com.operion.common.MultiTenancyConfig;
import com.operion.common.TenantContext;
import com.operion.finance.FeeService.AllocationInput;
import com.operion.finance.api.FeeOverviewController;
import com.operion.finance.api.FeeOverviewResponse;
import com.operion.finance.api.InvoiceController;
import com.operion.finance.api.InvoiceResponse;
import com.operion.finance.FeeService.InstallmentInput;
import com.operion.identity.Person;
import com.operion.identity.PersonRepository;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import com.operion.organisation.Campus;
import com.operion.organisation.CampusRepository;
import com.operion.organisation.Organisation;
import com.operion.organisation.OrganisationRepository;
import com.operion.audit.AuditLogRepository;
import com.operion.audit.AuditLogService;
import com.operion.customfield.CustomFieldDefinitionRepository;
import com.operion.customfield.CustomFieldService;
import com.operion.student.Student;
import com.operion.student.StudentDocumentRepository;
import com.operion.student.StudentEnrollment;
import com.operion.student.StudentEnrollmentRepository;
import com.operion.student.StudentExitRepository;
import com.operion.student.StudentIdGenerator;
import com.operion.student.StudentRepository;
import com.operion.student.StudentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/**
 * Proves the invoice/payment ledger: proportional discount at generation time, duplicate
 * generation rejection, multi-invoice allocation with sum validation, and that a
 * bounce/refund reverses Invoice.amountPaid additively without deleting/editing the
 * original Payment or PaymentAllocation rows. Per ai-context/erp-system-plan.md §3.2.
 */
@DataJpaTest
@Import({ MultiTenancyConfig.class, JpaConfig.class, FeeService.class, StudentIdGenerator.class })
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class InvoiceAndPaymentTest {

	private StudentService studentService;

	@Autowired
	private FeeService feeService;

	@Autowired
	private OrganisationRepository organisationRepository;

	@Autowired
	private CampusRepository campusRepository;

	@Autowired
	private AcademicYearRepository academicYearRepository;

	@Autowired
	private PersonRepository personRepository;

	@Autowired
	private GradeLevelRepository gradeLevelRepository;

	@Autowired
	private SchoolClassRepository schoolClassRepository;

	@Autowired
	private SectionRepository sectionRepository;

	@Autowired
	private FeeStructureInstallmentRepository feeStructureInstallmentRepository;

	@Autowired
	private InvoiceRepository invoiceRepository;

	@Autowired
	private PaymentRepository paymentRepository;

	@Autowired
	private RefundRepository refundRepository;

	@Autowired
	private AdjustmentRepository adjustmentRepository;

	@Autowired
	private PaymentAllocationRepository paymentAllocationRepository;

	@Autowired
	private StudentRepository studentRepository;

	@Autowired
	private StudentEnrollmentRepository studentEnrollmentRepository;

	@Autowired
	private StudentDocumentRepository studentDocumentRepository;

	@Autowired
	private StudentExitRepository studentExitRepository;

	@Autowired
	private StudentIdGenerator studentIdGenerator;

	@Autowired
	private AuditLogRepository auditLogRepository;

	@Autowired
	private CustomFieldDefinitionRepository customFieldDefinitionRepository;

	@BeforeEach
	void setUpStudentService() {
		studentService = new StudentService(studentRepository, studentEnrollmentRepository, studentDocumentRepository,
			studentExitRepository, sectionRepository, gradeLevelRepository, null, null, studentIdGenerator, new AuditLogService(auditLogRepository, new ObjectMapper()),
			new CustomFieldService(customFieldDefinitionRepository, new ObjectMapper()));
	}

	@AfterEach
	void clearTenant() {
		TenantContext.clear();
	}

	private record Fixture(AcademicYear academicYear, StudentFeeAssignment assignment, List<FeeStructureInstallment> installments) {
	}

	/** Two installments of 5000 each on a 10000 structure, discounted to an effective 9000 (90%). */
	private Fixture setUpFixture(String orgSlug, String admissionNumber) {
		Organisation organisation = organisationRepository.save(new Organisation("Test School", "Test School Trust", orgSlug));
		TenantContext.set(organisation.getId(), null);

		AcademicYear academicYear =
				academicYearRepository.save(new AcademicYear("2025-2026", LocalDate.of(2025, 6, 1), LocalDate.of(2026, 4, 30)));
		Campus campus = campusRepository.save(new Campus("Main Campus", "MAIN"));
		GradeLevel grade5 = gradeLevelRepository.save(new GradeLevel("Grade 5", 5, null));
		SchoolClass schoolClass = schoolClassRepository.save(new SchoolClass(academicYear, campus, grade5, null));
		Section section = sectionRepository.save(new Section(schoolClass, "A", 40, null));
		Person person = personRepository.save(new Person("Meera", "Nair"));

		Student student = studentService.admit(
				person, admissionNumber, LocalDate.of(2025, 5, 1), null, null, null, null, null, null, "Indian", null, null, null, null);
		StudentEnrollment enrollment = studentService.enroll(student, academicYear, section, 12, LocalDate.of(2025, 6, 1));

		FeeStructureGroup feeStructureGroup = feeService.createFeeStructureGroup("Grade 5 Annual Fees 2025-26", academicYear, schoolClass);
		FeeCategory feeCategory = feeService.createCategory("TUITION", "Tuition Fee", null, FeeCategoryType.GENERAL);
		FeeStructure feeStructure = feeService.createFeeStructure(feeStructureGroup, feeCategory, new BigDecimal("10000.00"),
				List.of(new InstallmentInput(1, LocalDate.of(2025, 6, 15), new BigDecimal("5000.00")),
						new InstallmentInput(2, LocalDate.of(2025, 10, 15), new BigDecimal("5000.00"))));

		StudentFeeAssignment assignment =
				feeService.assignFee(enrollment, feeStructure, new BigDecimal("1000.00"), "Sibling discount", 42L);
		List<FeeStructureInstallment> installments =
				feeStructureInstallmentRepository.findByFeeStructureIdOrderByInstallmentNumber(feeStructure.getId());

		return new Fixture(academicYear, assignment, installments);
	}

	@Autowired
	private StudentFeeAssignmentRepository studentFeeAssignmentRepository;

	@Test
	void bulkGenerationInvoicesOnlyDueInstallmentsAndIsSafeToRerun() {
		Fixture fixture = setUpFixture("fee-bulk-school", "ADM-310");
		BulkInvoiceService bulk = new BulkInvoiceService(studentFeeAssignmentRepository, feeStructureInstallmentRepository,
				invoiceRepository, feeService, org.mockito.Mockito.mock(FeeReminderService.class));
		Long yearId = fixture.academicYear().getId();
		LocalDate afterFirstDue = LocalDate.of(2025, 7, 1);

		BulkInvoiceService.Result preview = bulk.generateDue(yearId, null, afterFirstDue, true);
		assertThat(preview.toGenerate()).isEqualTo(1);
		assertThat(preview.generated()).isZero();
		assertThat(invoiceRepository.findByStudentFeeAssignmentId(fixture.assignment().getId())).isEmpty();

		BulkInvoiceService.Result first = bulk.generateDue(yearId, null, afterFirstDue, false);
		assertThat(first.generated()).isEqualTo(1);
		assertThat(first.failures()).isEmpty();

		BulkInvoiceService.Result rerun = bulk.generateDue(yearId, null, LocalDate.of(2026, 4, 30), false);
		assertThat(rerun.alreadyInvoiced()).isEqualTo(1);
		assertThat(rerun.generated()).isEqualTo(1);
		assertThat(invoiceRepository.findByStudentFeeAssignmentId(fixture.assignment().getId())).hasSize(2);
	}

	@Test
	void generatesProportionallyDiscountedInvoicesAndRejectsDuplicateGeneration() {
		Fixture fixture = setUpFixture("fee-invoice-school", "ADM-300");
		FeeStructureInstallment firstInstallment = fixture.installments().get(0);

		Invoice invoice = feeService.generateInvoice(fixture.assignment(), firstInstallment);

		assertThat(invoice.getTotalAmount()).isEqualByComparingTo("4500.00");
		assertThat(invoice.getInvoiceNumber()).isEqualTo("INV-2025-2026-000001");
		assertThat(invoice.getStatus()).isEqualTo(InvoiceStatus.ISSUED);

		assertThatThrownBy(() -> feeService.generateInvoice(fixture.assignment(), firstInstallment))
				.isInstanceOf(IllegalStateException.class);
	}

	@Test
	void theInvoiceListNamesTheFeeCategory() {
		Fixture fixture = setUpFixture("fee-category-school", "ADM-314");
		feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));

		assertThat(new InvoiceController(invoiceRepository, null, null).list(fixture.assignment().getStudentEnrollment().getId()))
				.extracting(InvoiceResponse::feeCategoryName).containsExactly("Tuition Fee");
	}

	@Test
	void allocatesOnePaymentAcrossMultipleInvoicesAndRejectsMismatchedAllocationSum() {
		Fixture fixture = setUpFixture("fee-payment-school", "ADM-301");
		Invoice invoice1 = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Invoice invoice2 = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(1));

		assertThatThrownBy(() -> feeService.recordPayment(fixture.academicYear(), new BigDecimal("9000.00"), PaymentMethod.CASH,
				LocalDate.of(2025, 6, 20), null, List.of(new AllocationInput(invoice1.getId(), new BigDecimal("4000.00")))))
				.isInstanceOf(InvalidRequestException.class);

		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("9000.00"), PaymentMethod.CASH,
				LocalDate.of(2025, 6, 20), "Full term settlement",
				List.of(new AllocationInput(invoice1.getId(), new BigDecimal("4500.00")),
						new AllocationInput(invoice2.getId(), new BigDecimal("4500.00"))));

		assertThat(payment.getReceiptNumber()).isEqualTo("RCT-2025-2026-000001");
		assertThat(payment.getStatus()).isEqualTo(PaymentStatus.CLEARED);

		Invoice reloadedInvoice1 = invoiceRepository.findById(invoice1.getId()).orElseThrow();
		Invoice reloadedInvoice2 = invoiceRepository.findById(invoice2.getId()).orElseThrow();
		assertThat(reloadedInvoice1.getStatus()).isEqualTo(InvoiceStatus.PAID);
		assertThat(reloadedInvoice1.getOutstanding()).isEqualByComparingTo("0.00");
		assertThat(reloadedInvoice2.getStatus()).isEqualTo(InvoiceStatus.PAID);
	}

	@Test
	void chequePaymentPersistsItsNumberAndBankName() {
		Fixture fixture = setUpFixture("fee-cheque-school", "ADM-304");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("1000.00"), PaymentMethod.CHEQUE,
				LocalDate.of(2025, 6, 20), null, List.of(new AllocationInput(invoice.getId(), new BigDecimal("1000.00"))),
				"CHQ-000123", "State Bank");

		Payment reloaded = paymentRepository.findById(payment.getId()).orElseThrow();
		assertThat(reloaded.getPaymentReference()).isEqualTo("CHQ-000123");
		assertThat(reloaded.getPaymentBankName()).isEqualTo("State Bank");
	}

	@Test
	void bouncingAPaymentReversesAmountPaidWithoutDeletingTheAllocation() {
		Fixture fixture = setUpFixture("fee-bounce-school", "ADM-302");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("4500.00"), PaymentMethod.CHEQUE,
				LocalDate.of(2025, 6, 20), null, List.of(new AllocationInput(invoice.getId(), new BigDecimal("4500.00"))),
				"CHQ-000124", "State Bank");

		Payment bounced = feeService.bouncePayment(payment);
		assertThat(bounced.getStatus()).isEqualTo(PaymentStatus.BOUNCED);

		Invoice reloadedInvoice = invoiceRepository.findById(invoice.getId()).orElseThrow();
		assertThat(reloadedInvoice.getAmountPaid()).isEqualByComparingTo("0.00");
		assertThat(reloadedInvoice.getStatus()).isEqualTo(InvoiceStatus.ISSUED);
		assertThat(paymentAllocationRepository.findByPaymentId(payment.getId())).hasSize(1);

		assertThatThrownBy(() -> feeService.bouncePayment(bounced)).isInstanceOf(IllegalStateException.class);
	}

	private Payment payOne(Fixture fixture, Invoice invoice, PaymentMethod method, String amount) {
		return feeService.recordPayment(fixture.academicYear(), new BigDecimal(amount), method, LocalDate.of(2025, 6, 20), null,
				List.of(new AllocationInput(invoice.getId(), new BigDecimal(amount))));
	}

	@Test
	void cancellingAPaymentReversesAmountPaidAndKeepsTheRecord() {
		Fixture fixture = setUpFixture("fee-cancel-school", "ADM-310");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4500.00");

		feeService.cancelPayment(payment, "  Entered against wrong student ", 9L);

		Payment reloaded = paymentRepository.findById(payment.getId()).orElseThrow();
		assertThat(reloaded.getStatus()).isEqualTo(PaymentStatus.CANCELLED);
		assertThat(reloaded.getCancelReason()).isEqualTo("Entered against wrong student");
		assertThat(reloaded.getCancelApprovedBy()).isEqualTo(9L);
		assertThat(reloaded.getCancelledAt()).isNotNull();
		assertThat(reloaded.getReceiptNumber()).isEqualTo(payment.getReceiptNumber());
		Invoice reloadedInvoice = invoiceRepository.findById(invoice.getId()).orElseThrow();
		assertThat(reloadedInvoice.getAmountPaid()).isEqualByComparingTo("0.00");
		assertThat(paymentAllocationRepository.findByPaymentId(payment.getId())).hasSize(1);
	}

	@Test
	void cancellingAPartiallyRefundedPaymentReversesOnlyTheNet() {
		Fixture fixture = setUpFixture("fee-cancel-refund-school", "ADM-311");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.UPI, "4500.00");
		feeService.recordRefund(payment, invoiceRepository.findById(invoice.getId()).orElseThrow(), new BigDecimal("1500.00"),
				"Overpayment", 9L, LocalDate.of(2025, 6, 25), null, null);

		feeService.cancelPayment(paymentRepository.findById(payment.getId()).orElseThrow(), "Mistake", 9L);

		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0.00");
		assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
	}

	@Test
	void anOnlinePaymentCanBeCancelled() {
		Fixture fixture = setUpFixture("fee-cancel-online-school", "ADM-312");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.ONLINE, "4500.00");

		feeService.cancelPayment(payment, "Duplicate entry", 9L);

		assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.CANCELLED);
		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0.00");
	}

	@Test
	void aNonClearedPaymentCannotBeCancelled() {
		Fixture fixture = setUpFixture("fee-cancel-twice-school", "ADM-313");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment cancelled = payOne(fixture, invoice, PaymentMethod.CASH, "1000.00");
		feeService.cancelPayment(cancelled, "Mistake", 9L);
		Payment bounced = payOne(fixture, invoice, PaymentMethod.BANK_TRANSFER, "1000.00");
		feeService.bouncePayment(bounced);

		assertThatThrownBy(() -> feeService.cancelPayment(paymentRepository.findById(cancelled.getId()).orElseThrow(), "Again", 9L))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> feeService.cancelPayment(paymentRepository.findById(bounced.getId()).orElseThrow(), "Again", 9L))
				.isInstanceOf(InvalidRequestException.class);
		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0.00");
	}

	@Test
	void cancellingNeedsAReasonAndAnApprover() {
		Fixture fixture = setUpFixture("fee-cancel-blank-school", "ADM-314");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "1000.00");

		assertThatThrownBy(() -> feeService.cancelPayment(payment, "   ", 9L)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> feeService.cancelPayment(payment, "Mistake", null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> feeService.cancelPayment(payment, "x".repeat(501), 9L)).isInstanceOf(InvalidRequestException.class);
		assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.CLEARED);
		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("1000.00");
	}

	@Test
	void onlyChequeAndBankTransferPaymentsCanBounce() {
		Fixture fixture = setUpFixture("fee-bounce-cash-school", "ADM-315");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment cash = payOne(fixture, invoice, PaymentMethod.CASH, "1000.00");

		assertThatThrownBy(() -> feeService.bouncePayment(cash)).isInstanceOf(InvalidRequestException.class);
		assertThat(paymentRepository.findById(cash.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.CLEARED);
		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("1000.00");
	}

	@Autowired
	private org.springframework.transaction.PlatformTransactionManager transactionManager;

	@Autowired
	private org.springframework.jdbc.core.JdbcTemplate jdbcTemplate;

	/** Runs {@code first} and, before its transaction commits, starts {@code second} in another thread; returns what second threw. */
	private Throwable overlapping(Runnable first, Runnable second) throws Exception {
		Long organisationId = TenantContext.getOrganisationId();
		java.util.concurrent.CompletableFuture<Throwable> outcome = new java.util.concurrent.CompletableFuture<>();
		Thread thread = new Thread(() -> {
			TenantContext.set(organisationId, null);
			try {
				second.run();
				outcome.complete(null);
			} catch (Throwable t) {
				outcome.complete(t);
			} finally {
				TenantContext.clear();
			}
		});
		new org.springframework.transaction.support.TransactionTemplate(transactionManager).executeWithoutResult(status -> {
			first.run();
			thread.start();
			org.awaitility.Awaitility.await().pollInSameThread().atMost(java.time.Duration.ofSeconds(15)).until(() -> jdbcTemplate.queryForObject(
					"select count(*) from information_schema.sessions where blocker_id is not null", Integer.class) > 0);
			assertThat(outcome).as("the second change waits for the first").isNotDone();
		});
		return outcome.get(20, java.util.concurrent.TimeUnit.SECONDS);
	}

	@Test
	void aSecondRefundOfTheSameMoneyWaitsAndIsRefused() throws Exception {
		Fixture fixture = setUpFixture("fee-refund-race-school", "ADM-330");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4000.00");
		Runnable refund = () -> feeService.recordRefund(payment, invoice, new BigDecimal("4000.00"), "Left", 9L, LocalDate.of(2025, 6, 25), null, null);

		assertThat(overlapping(refund, refund)).isInstanceOf(InvalidRequestException.class).hasMessageContaining("exceeds");

		assertThat(refundRepository.findByPaymentId(payment.getId())).hasSize(1);
		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0.00");
	}

	@Test
	void cancellingAPaymentSplitTwiceOverOneInvoiceTakesARefundOffOnce() {
		Fixture fixture = setUpFixture("fee-split-cancel-school", "ADM-333");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("3000.00"), PaymentMethod.CASH, LocalDate.of(2025, 6, 20), null,
				List.of(new FeeService.AllocationInput(invoice.getId(), new BigDecimal("1000.00")),
						new FeeService.AllocationInput(invoice.getId(), new BigDecimal("2000.00"))));
		feeService.recordRefund(payment, invoice, new BigDecimal("500.00"), "Left", 9L, LocalDate.of(2025, 6, 25), null, null);

		feeService.cancelPayment(payment, "Entered twice", 9L);

		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0.00");
	}

	@Test
	void cancellingDuringARefundReversesOnlyWhatIsLeft() throws Exception {
		Fixture fixture = setUpFixture("fee-cancel-race-school", "ADM-331");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		payOne(fixture, invoice, PaymentMethod.CASH, "500.00");
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4000.00");

		assertThat(overlapping(
				() -> feeService.recordRefund(payment, invoice, new BigDecimal("1500.00"), "Left", 9L, LocalDate.of(2025, 6, 25), null, null),
				() -> feeService.cancelPayment(payment, "Entered twice", 9L))).isNull();

		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("500.00");
	}

	@Test
	void aPaymentArrivingDuringARefundIsNotLost() throws Exception {
		Fixture fixture = setUpFixture("fee-pay-race-school", "ADM-332");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4000.00");

		assertThat(overlapping(() -> payOne(fixture, invoice, PaymentMethod.CASH, "500.00"),
				() -> feeService.recordRefund(payment, invoice, new BigDecimal("1000.00"), "Left", 9L, LocalDate.of(2025, 6, 25), null, null))).isNull();

		assertThat(invoiceRepository.findById(invoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("3500.00");
	}

	@Test
	void refundReducesAmountPaidAsAnAdditiveReversal() {
		Fixture fixture = setUpFixture("fee-refund-school", "ADM-303");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("4500.00"), PaymentMethod.UPI,
				LocalDate.of(2025, 6, 20), null, List.of(new AllocationInput(invoice.getId(), new BigDecimal("4500.00"))));

		Invoice paidInvoice = invoiceRepository.findById(invoice.getId()).orElseThrow();
		Refund refund = feeService.recordRefund(payment, paidInvoice, new BigDecimal("1500.00"), "Overpayment", 9L, LocalDate.of(2025, 6, 25), null, null);

		assertThat(refund.getAmount()).isEqualByComparingTo("1500.00");
		Invoice reloadedInvoice = invoiceRepository.findById(invoice.getId()).orElseThrow();
		assertThat(reloadedInvoice.getAmountPaid()).isEqualByComparingTo("3000.00");
		assertThat(reloadedInvoice.getStatus()).isEqualTo(InvoiceStatus.PARTIALLY_PAID);
	}

	@Test
	void aRefundNoLongerOwedAlsoReducesTheInvoiceAndRecordsTheAdjustment() {
		Fixture fixture = setUpFixture("fee-refund-not-owed-school", "ADM-316");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4000.00");

		feeService.recordRefund(payment, invoiceRepository.findById(invoice.getId()).orElseThrow(), new BigDecimal("1500.00"),
				"Overcharged", 9L, LocalDate.of(2025, 6, 25), null, null, false);

		Invoice reloaded = invoiceRepository.findById(invoice.getId()).orElseThrow();
		assertThat(reloaded.getAmountPaid()).isEqualByComparingTo("2500.00");
		assertThat(reloaded.getTotalAmount()).isEqualByComparingTo("3000.00");
		// 500 was owed before the refund, and still is.
		assertThat(reloaded.getOutstanding()).isEqualByComparingTo("500.00");
		assertThat(adjustmentRepository.findAll()).singleElement()
				.satisfies(a -> assertThat(a.getAmount()).isEqualByComparingTo("-1500.00"));
	}

	@Test
	void aFullRefundNoLongerOwedLeavesNothingDue() {
		Fixture fixture = setUpFixture("fee-refund-all-school", "ADM-317");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4500.00");

		feeService.recordRefund(payment, invoiceRepository.findById(invoice.getId()).orElseThrow(), new BigDecimal("4500.00"),
				"Left the school", 9L, LocalDate.of(2025, 6, 25), null, null, false);

		Invoice reloaded = invoiceRepository.findById(invoice.getId()).orElseThrow();
		assertThat(reloaded.getTotalAmount()).isEqualByComparingTo("0.00");
		assertThat(reloaded.getOutstanding()).isEqualByComparingTo("0.00");
	}

	@Test
	void refundInFullReturnsWhatThePaymentStillHoldsOnEveryInvoiceAndOnlyOnce() {
		Fixture fixture = setUpFixture("fee-refund-full-school", "ADM-330");
		Long enrollmentId = fixture.assignment().getStudentEnrollment().getId();
		Invoice first = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Invoice second = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(1));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("9000.00"), PaymentMethod.CASH, LocalDate.of(2025, 6, 20), null,
				List.of(new AllocationInput(first.getId(), new BigDecimal("4500.00")), new AllocationInput(second.getId(), new BigDecimal("4500.00"))));
		feeService.recordRefund(payment, invoiceRepository.findById(first.getId()).orElseThrow(), new BigDecimal("500.00"), "Part", 9L,
				LocalDate.of(2025, 6, 21), null, null);

		assertThat(feeService.heldPayments(enrollmentId)).singleElement().satisfies(held -> {
			assertThat(held.remaining()).isEqualByComparingTo("8500.00");
			assertThat(held.paymentRemaining()).isEqualByComparingTo("8500.00");
			assertThat(held.shared()).isFalse();
		});
		LocalDate date = LocalDate.of(2025, 6, 25);
		assertThatThrownBy(() -> feeService.refundInFull(payment.getId(), enrollmentId, new BigDecimal("9000.00"), "Left school", 9L, date, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("has changed");
		assertThatThrownBy(() -> feeService.refundInFull(payment.getId(), enrollmentId + 999, new BigDecimal("8500.00"), "Left school", 9L, date, false))
				.isInstanceOf(InvalidRequestException.class).hasMessageContaining("nothing to refund");
		assertThat(refundRepository.findByPaymentId(payment.getId())).hasSize(1);

		assertThat(feeService.refundInFull(payment.getId(), enrollmentId, new BigDecimal("8500.00"), "Left school", 9L, date, false)).hasSize(2);
		assertThat(invoiceRepository.findById(first.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("0");
		assertThat(invoiceRepository.findById(second.getId()).orElseThrow().getOutstanding()).isEqualByComparingTo("0");
		assertThat(feeService.heldPayments(enrollmentId)).isEmpty();
		assertThatThrownBy(() -> feeService.refundInFull(payment.getId(), enrollmentId, new BigDecimal("8500.00"), "Left school", 9L, date, false))
				.isInstanceOf(InvalidRequestException.class);

		Long paymentId = payment.getId();
		setUpFixture("fee-refund-full-other", "ADM-331");
		assertThat(feeService.heldPayments(enrollmentId)).isEmpty();
		assertThatThrownBy(() -> feeService.refundInFull(paymentId, enrollmentId, new BigDecimal("8500.00"), "x", 9L, date, false))
				.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void aPaymentSharedWithASiblingRefundsOnlyThisStudentsPart() {
		Fixture fixture = setUpFixture("fee-refund-shared-school", "ADM-332");
		StudentEnrollment mine = fixture.assignment().getStudentEnrollment();
		Student sibling = studentService.admit(personRepository.save(new Person("Rohan", "Nair")), "ADM-333", LocalDate.of(2025, 5, 1), null, null,
				null, null, null, null, "Indian", null, null, null, null);
		StudentEnrollment siblingEnrollment = studentService.enroll(sibling, fixture.academicYear(), mine.getSection(), 13, LocalDate.of(2025, 6, 1));
		StudentFeeAssignment siblingFee = feeService.assignFee(siblingEnrollment, fixture.assignment().getFeeStructure(), null, null, null);
		Invoice myInvoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Invoice siblingInvoice = feeService.generateInvoice(siblingFee, fixture.installments().get(0));
		Payment payment = feeService.recordPayment(fixture.academicYear(), new BigDecimal("9500.00"), PaymentMethod.CASH, LocalDate.of(2025, 6, 20), null,
				List.of(new AllocationInput(myInvoice.getId(), new BigDecimal("4500.00")), new AllocationInput(siblingInvoice.getId(), new BigDecimal("5000.00"))));

		assertThat(feeService.heldPayments(mine.getId())).singleElement().satisfies(held -> {
			assertThat(held.remaining()).isEqualByComparingTo("4500.00");
			assertThat(held.paymentRemaining()).isEqualByComparingTo("9500.00");
			assertThat(held.shared()).isTrue();
		});
		feeService.refundInFull(payment.getId(), mine.getId(), new BigDecimal("4500.00"), "Left school", 9L, LocalDate.of(2025, 6, 25), true);
		assertThat(invoiceRepository.findById(myInvoice.getId()).orElseThrow().getOutstanding()).isEqualByComparingTo("4500.00");
		assertThat(invoiceRepository.findById(siblingInvoice.getId()).orElseThrow().getAmountPaid()).isEqualByComparingTo("5000.00");
	}

	@Test
	void refundsAreListedForTheirStudentAndHiddenFromAnotherSchool() {
		Fixture fixture = setUpFixture("fee-refund-list-school", "ADM-318");
		Invoice invoice = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		Payment payment = payOne(fixture, invoice, PaymentMethod.CASH, "4500.00");
		feeService.recordRefund(payment, invoiceRepository.findById(invoice.getId()).orElseThrow(), new BigDecimal("100.00"),
				"Overcharged", 9L, LocalDate.of(2025, 6, 25), null, null);
		Long enrollmentId = fixture.assignment().getStudentEnrollment().getId();

		assertThat(refundRepository.findByInvoice_StudentFeeAssignment_StudentEnrollmentIdOrderByRefundDateAscIdAsc(enrollmentId))
				.singleElement().satisfies(r -> assertThat(r.getAmount()).isEqualByComparingTo("100.00"));

		setUpFixture("fee-refund-other-school", "ADM-319");
		assertThat(refundRepository.findByInvoice_StudentFeeAssignment_StudentEnrollmentIdOrderByRefundDateAscIdAsc(enrollmentId)).isEmpty();
	}

	@Test
	void feeOverviewRollsUpTotalsLedgerAndBreakdownsFromInvoices() {
		Fixture fixture = setUpFixture("fee-overview-school", "ADM-305");
		Invoice invoice1 = feeService.generateInvoice(fixture.assignment(), fixture.installments().get(0));
		feeService.generateInvoice(fixture.assignment(), fixture.installments().get(1));
		feeService.recordPayment(fixture.academicYear(), new BigDecimal("4500.00"), PaymentMethod.CASH, LocalDate.of(2025, 6, 20), null,
				List.of(new AllocationInput(invoice1.getId(), new BigDecimal("4500.00"))));

		FeeOverviewController controller = new FeeOverviewController(invoiceRepository);
		FeeOverviewResponse overview = controller.overview(fixture.academicYear().getId(), null);

		assertThat(overview.totalFees()).isEqualByComparingTo("9000.00");
		assertThat(overview.collected()).isEqualByComparingTo("4500.00");
		assertThat(overview.outstanding()).isEqualByComparingTo("4500.00");
		// Both due dates are in 2025, so the unpaid second installment is overdue today.
		assertThat(overview.overdue()).isEqualByComparingTo("4500.00");

		assertThat(overview.ledger()).hasSize(1);
		FeeOverviewResponse.LedgerRow row = overview.ledger().get(0);
		assertThat(row.studentName()).isEqualTo("Meera Nair");
		assertThat(row.admissionNumber()).isEqualTo("ADM-305");
		assertThat(row.classLabel()).isEqualTo("Grade 5 - A");
		assertThat(row.paid()).isEqualByComparingTo("4500.00");
		assertThat(row.nextDueDate()).isEqualTo(LocalDate.of(2025, 10, 15));
		assertThat(row.status()).isEqualTo("OVERDUE");

		assertThat(overview.byClass()).hasSize(1);
		assertThat(overview.byClass().get(0).classLabel()).isEqualTo("Grade 5");
		assertThat(overview.byClass().get(0).percent()).isEqualTo(50);
		assertThat(overview.byType()).hasSize(1);
		assertThat(overview.byType().get(0).name()).isEqualTo("Tuition Fee");
		assertThat(overview.byType().get(0).amount()).isEqualByComparingTo("9000.00");
		assertThat(overview.trend()).hasSize(6);

		assertThat(controller.overview(fixture.academicYear().getId() + 999, null).ledger()).isEmpty();
		Long campusId = fixture.assignment().getStudentEnrollment().getSection().getSchoolClass().getCampus().getId();
		assertThat(controller.overview(fixture.academicYear().getId(), campusId).ledger()).hasSize(1);
		FeeOverviewResponse otherCampus = controller.overview(fixture.academicYear().getId(), campusId + 999);
		assertThat(otherCampus.ledger()).isEmpty();
		assertThat(otherCampus.totalFees()).isEqualByComparingTo("0");
	}
}
