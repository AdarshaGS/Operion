package com.operion.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Collectors;

import com.operion.academic.SchoolClass;
import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.common.TenantContext;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearGuard;
import com.operion.organisation.DocumentNumberFormatter;
import com.operion.organisation.OrganisationBranding;
import com.operion.organisation.OrganisationBrandingRepository;
import com.operion.student.StudentEnrollment;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Owns fee structure setup, student fee assignment (with discount), invoice generation,
 * and the payment/bounce/refund ledger. Money is never edited or deleted here - a wrong
 * payment is bounced, a wrong collection is refunded, both additive reversing events;
 * a wrong fee assignment is superseded once an invoice exists off it. Per
 * ai-context/erp-system-plan.md §3.2.
 */
@Service
public class FeeService {

	private final FeeCategoryRepository feeCategoryRepository;
	private final FeeStructureGroupRepository feeStructureGroupRepository;
	private final FeeStructureRepository feeStructureRepository;
	private final FeeStructureInstallmentRepository feeStructureInstallmentRepository;
	private final StudentFeeAssignmentRepository studentFeeAssignmentRepository;
	private final InvoiceRepository invoiceRepository;
	private final PaymentRepository paymentRepository;
	private final PaymentAllocationRepository paymentAllocationRepository;
	private final RefundRepository refundRepository;
	private final AdjustmentRepository adjustmentRepository;
	private final WaiverRepository waiverRepository;
	private final FeeDocumentCounterRepository feeDocumentCounterRepository;
	private final OrganisationBrandingRepository organisationBrandingRepository;
	// ObjectProvider, not AuditLogService directly: FeeService is @Import-ed into ~a dozen
	// @DataJpaTest slices that have no ObjectMapper bean (see AuditLogService's dependency), so
	// a hard dependency would break every one of them. Always present in the real app.
	private final ObjectProvider<AuditLogService> auditLogService;
	// Optional field, not a constructor arg: slices and tests that build FeeService by hand
	// have no such bean and fall back to creating the counter inline (fine single-threaded).
	@Autowired(required = false)
	private FeeDocumentCounterInitializer counterInitializer;
	// Optional for the same reason: when absent (hand-built FeeService, narrow slices) no admission-fee
	// clearance is tracked, which is exactly the pre-existing behaviour.
	@Autowired(required = false)
	private AdmissionFeeClearanceService admissionFeeClearanceService;

	public FeeService(FeeCategoryRepository feeCategoryRepository, FeeStructureGroupRepository feeStructureGroupRepository,
			FeeStructureRepository feeStructureRepository, FeeStructureInstallmentRepository feeStructureInstallmentRepository,
			StudentFeeAssignmentRepository studentFeeAssignmentRepository, InvoiceRepository invoiceRepository,
			PaymentRepository paymentRepository, PaymentAllocationRepository paymentAllocationRepository,
			RefundRepository refundRepository, AdjustmentRepository adjustmentRepository, WaiverRepository waiverRepository,
			FeeDocumentCounterRepository feeDocumentCounterRepository, OrganisationBrandingRepository organisationBrandingRepository,
			ObjectProvider<AuditLogService> auditLogService) {
		this.feeCategoryRepository = feeCategoryRepository;
		this.feeStructureGroupRepository = feeStructureGroupRepository;
		this.feeStructureRepository = feeStructureRepository;
		this.feeStructureInstallmentRepository = feeStructureInstallmentRepository;
		this.studentFeeAssignmentRepository = studentFeeAssignmentRepository;
		this.invoiceRepository = invoiceRepository;
		this.paymentRepository = paymentRepository;
		this.paymentAllocationRepository = paymentAllocationRepository;
		this.refundRepository = refundRepository;
		this.adjustmentRepository = adjustmentRepository;
		this.waiverRepository = waiverRepository;
		this.feeDocumentCounterRepository = feeDocumentCounterRepository;
		this.organisationBrandingRepository = organisationBrandingRepository;
		this.auditLogService = auditLogService;
	}

	private void audit(String entityType, Long entityId, String action, Object before, Object after) {
		auditLogService.ifAvailable(service -> service.record(entityType, entityId, action, before, after));
	}

	public FeeCategory createCategory(String code, String name, String description, FeeCategoryType categoryType) {
		return feeCategoryRepository.save(new FeeCategory(code, name, description, categoryType));
	}

	public FeeCategory createCategory(String code, String name, String description, FeeCategoryType categoryType,
			boolean requiredAtAdmission) {
		return feeCategoryRepository.save(new FeeCategory(code, name, description, categoryType, requiredAtAdmission));
	}

	/** Takes effect for students enrolled from now on; admission fees already assigned are left as they are. */
	@Transactional
	public FeeCategory setCategoryRequiredAtAdmission(FeeCategory requested, boolean requiredAtAdmission) {
		FeeCategory category = lockCategory(requested);
		category.setRequiredAtAdmission(requiredAtAdmission);
		return feeCategoryRepository.save(category);
	}

	/** Code and type stay as created. The new name shows everywhere at once, including on fees already charged. */
	@Transactional
	public FeeCategory updateCategory(FeeCategory requested, String name, String description, boolean requiredAtAdmission) {
		FeeCategory category = lockCategory(requested);
		Map<String, Object> before = categoryDetails(category);
		category.describe(name.strip(), description == null || description.isBlank() ? null : description.strip());
		category.setRequiredAtAdmission(requiredAtAdmission);
		FeeCategory saved = feeCategoryRepository.save(category);
		audit("FeeCategory", saved.getId(), "UPDATED", before, categoryDetails(saved));
		return saved;
	}

	/** Read again under a lock: the caller loaded its copy before this transaction, so saving that one could undo another change. */
	private FeeCategory lockCategory(FeeCategory requested) {
		return feeCategoryRepository.findByIdForUpdate(requested.getId())
				.orElseThrow(() -> new IllegalArgumentException("No fee category with id " + requested.getId()));
	}

	private static Map<String, Object> categoryDetails(FeeCategory category) {
		return Map.of("name", category.getName(), "description", category.getDescription() == null ? "" : category.getDescription(),
				"requiredAtAdmission", category.isRequiredAtAdmission());
	}

	/** Only a category no class has a fee for can go; otherwise charged fees and invoices would lose what they are for. */
	@Transactional
	public void deleteCategory(FeeCategory requested) {
		FeeCategory category = lockCategory(requested);
		if (feeStructureRepository.countByFeeCategoryId(category.getId()) > 0) {
			throw new IllegalStateException(category.getName() + " can't be deleted because it is already used in a class's fees");
		}
		feeCategoryRepository.delete(category);
		audit("FeeCategory", category.getId(), "DELETED", category.getName(), null);
	}

	/** The named "one fee structure, several components" setup - see FeeStructureGroup. */
	@Transactional
	public FeeStructureGroup createFeeStructureGroup(String name, AcademicYear academicYear, SchoolClass schoolClass) {
		AcademicYearGuard.requireOpen(academicYear, "creating a fee structure group");
		return feeStructureGroupRepository.save(new FeeStructureGroup(name, academicYear, schoolClass));
	}

	/** Validates the installments sum to exactly the structure's amount before saving anything. */
	@Transactional
	public FeeStructure createFeeStructure(FeeStructureGroup feeStructureGroup, FeeCategory feeCategory,
			BigDecimal amount, List<InstallmentInput> installments) {
		return createFeeStructure(feeStructureGroup, feeCategory, amount, installments, PaymentFrequency.MONTHLY, null);
	}

	@Transactional
	public FeeStructure createFeeStructure(FeeStructureGroup feeStructureGroup, FeeCategory feeCategory, BigDecimal amount,
			List<InstallmentInput> installments, PaymentFrequency paymentFrequency, BigDecimal oneShotDiscountAmount) {
		AcademicYearGuard.requireOpen(feeStructureGroup.getAcademicYear(), "creating a fee structure");
		validateStructureInput(amount, installments, oneShotDiscountAmount);

		FeeStructure structure = feeStructureRepository.save(
				new FeeStructure(feeStructureGroup, feeCategory, amount, paymentFrequency, oneShotDiscountAmount));
		for (InstallmentInput input : installments) {
			feeStructureInstallmentRepository.save(
					new FeeStructureInstallment(structure, input.installmentNumber(), input.dueDate(), input.amount()));
		}
		return structure;
	}

	/** The rules for a fee line's amount and instalments - shared by createFeeStructure and the apply-fee dry run. */
	public static void validateStructureInput(BigDecimal amount, List<InstallmentInput> installments, BigDecimal oneShotDiscountAmount) {
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("A fee structure amount must be greater than zero");
		}
		if (installments == null || installments.isEmpty()) {
			throw new InvalidRequestException("A fee structure needs at least one installment");
		}
		if (installments.stream().anyMatch(i -> i == null || i.amount() == null || i.amount().signum() <= 0 || i.dueDate() == null)) {
			throw new InvalidRequestException("Every installment needs a due date and an amount greater than zero");
		}
		if (installments.stream().map(InstallmentInput::installmentNumber).distinct().count() != installments.size()) {
			throw new InvalidRequestException("Installment numbers must be unique within a fee structure");
		}
		if (oneShotDiscountAmount != null && (oneShotDiscountAmount.signum() < 0 || oneShotDiscountAmount.compareTo(amount) > 0)) {
			throw new InvalidRequestException("A one-shot discount must be between zero and the structure amount");
		}
		BigDecimal installmentTotal = installments.stream().map(InstallmentInput::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
		if (installmentTotal.compareTo(amount) != 0) {
			throw new InvalidRequestException(
					"Installment amounts (" + installmentTotal + ") must sum to the structure amount (" + amount + ")");
		}
	}

	/** discountAmount may be null/zero; a non-zero discount requires a reason and an approver. */
	@Transactional
	public StudentFeeAssignment assignFee(StudentEnrollment studentEnrollment, FeeStructure feeStructure,
			BigDecimal discountAmount, String discountReason, Long approvedBy) {
		return assignFee(studentEnrollment, feeStructure, discountAmount, discountReason, approvedBy, null, null, null);
	}

	@Transactional
	public StudentFeeAssignment assignFee(StudentEnrollment studentEnrollment, FeeStructure feeStructure,
			BigDecimal discountAmount, String discountReason, Long approvedBy, PaymentFrequency paymentFrequency,
			String proofFileReference, String proofFileName) {
		FeeStructureGroup feeStructureGroup = feeStructure.getFeeStructureGroup();
		AcademicYearGuard.requireOpen(feeStructureGroup.getAcademicYear(), "assigning a fee");
		AcademicYearGuard.requireOpen(studentEnrollment.getAcademicYear(), "assigning a fee");
		if (!studentEnrollment.getAcademicYear().getId().equals(feeStructureGroup.getAcademicYear().getId())) {
			throw new InvalidRequestException("Enrollment and fee structure are for different academic years");
		}
		if (!studentEnrollment.getSection().getSchoolClass().getId().equals(feeStructureGroup.getSchoolClass().getId())) {
			throw new InvalidRequestException("Enrollment and fee structure are for different classes");
		}
		boolean alreadyAssigned = studentFeeAssignmentRepository.findByStudentEnrollmentId(studentEnrollment.getId()).stream()
				.anyMatch(a -> a.getStatus() == StudentFeeAssignmentStatus.ACTIVE && a.getFeeStructure().getId().equals(feeStructure.getId()));
		if (alreadyAssigned) {
			throw new IllegalStateException("This fee structure is already assigned to the enrollment");
		}

		BigDecimal discount = normalizeDiscount(discountAmount);
		requireValidDiscount(discount, feeStructure.getAmount(), discountReason, approvedBy);

		BigDecimal effective = feeStructure.getAmount().subtract(discount);
		return studentFeeAssignmentRepository.save(
				new StudentFeeAssignment(studentEnrollment, feeStructure, feeStructure.getAmount(), discount, effective, discountReason, approvedBy,
						paymentFrequency, proofFileReference, proofFileName));
	}

	/**
	 * Pre-invoice, mutates the existing row in place. Once any Invoice exists off it,
	 * closes it (SUPERSEDED) and inserts a new row instead - see StudentFeeAssignment.
	 */
	@Transactional
	public StudentFeeAssignment reviseAssignment(
			StudentFeeAssignment assignment, BigDecimal discountAmount, String discountReason, Long approvedBy) {
		return reviseAssignment(assignment, discountAmount, discountReason, approvedBy, null, null, null);
	}

	/** A null paymentFrequency / proof keeps what the assignment already carries. */
	@Transactional
	public StudentFeeAssignment reviseAssignment(StudentFeeAssignment assignment, BigDecimal discountAmount, String discountReason,
			Long approvedBy, PaymentFrequency paymentFrequency, String proofFileReference, String proofFileName) {
		AcademicYearGuard.requireOpen(assignment.getStudentEnrollment().getAcademicYear(), "revising a fee assignment");
		PaymentFrequency frequency = paymentFrequency != null ? paymentFrequency : assignment.getPaymentFrequency();
		String proofRef = proofFileReference != null ? proofFileReference : assignment.getProofFileReference();
		String proofName = proofFileReference != null ? proofFileName : assignment.getProofFileName();
		BigDecimal discount = normalizeDiscount(discountAmount);
		requireValidDiscount(discount, assignment.getBaseAmount(), discountReason, approvedBy);
		BigDecimal effective = assignment.getBaseAmount().subtract(discount);

		if (invoiceRepository.existsByStudentFeeAssignmentId(assignment.getId())) {
			assignment.supersede();
			studentFeeAssignmentRepository.save(assignment);
			return studentFeeAssignmentRepository.save(new StudentFeeAssignment(assignment.getStudentEnrollment(),
					assignment.getFeeStructure(), assignment.getBaseAmount(), discount, effective, discountReason, approvedBy,
					frequency, proofRef, proofName));
		}
		assignment.updateDiscount(discount, effective, discountReason, approvedBy);
		assignment.updateDetails(frequency, proofRef, proofName);
		return studentFeeAssignmentRepository.save(assignment);
	}

	/**
	 * Ends an assignment when its service stops. Idempotent. No AcademicYearGuard: a bed must stay
	 * releasable after a year closes; invoices already raised are untouched.
	 */
	@Transactional
	public StudentFeeAssignment endAssignment(StudentFeeAssignment assignment) {
		if (assignment.getStatus() != StudentFeeAssignmentStatus.ACTIVE) {
			return assignment;
		}
		assignment.end();
		return studentFeeAssignmentRepository.save(assignment);
	}

	/**
	 * Assigns a service's fee, or carries on with the one that ended earlier in the same enrollment, so a student who
	 * comes back is not charged again for what was already invoiced.
	 */
	@Transactional
	public StudentFeeAssignment assignOrResumeFee(StudentEnrollment studentEnrollment, FeeStructure feeStructure) {
		List<StudentFeeAssignment> earlier = studentFeeAssignmentRepository.findByStudentEnrollmentId(studentEnrollment.getId()).stream()
				.filter(a -> a.getFeeStructure().getId().equals(feeStructure.getId()))
				.toList();
		StudentFeeAssignment ended = earlier.stream().filter(a -> a.getStatus() == StudentFeeAssignmentStatus.ENDED)
				.max(Comparator.comparing(StudentFeeAssignment::getId)).orElse(null);
		if (ended == null || earlier.stream().anyMatch(a -> a.getStatus() == StudentFeeAssignmentStatus.ACTIVE)) {
			return assignFee(studentEnrollment, feeStructure, null, null, null);
		}
		AcademicYearGuard.requireOpen(studentEnrollment.getAcademicYear(), "assigning a fee");
		ended.resume();
		return studentFeeAssignmentRepository.save(ended);
	}

	/** One invoice per (assignment, installment) - rejects a second generation for the same pair. */
	@Transactional
	public Invoice generateInvoice(StudentFeeAssignment assignment, FeeStructureInstallment installment) {
		return generateInvoice(assignment, installment, false);
	}

	/** {@code admissionInvoice} flags the invoice as part of the student's admission-fee requirement - see AdmissionFeeService. */
	@Transactional
	public Invoice generateInvoice(StudentFeeAssignment assignment, FeeStructureInstallment installment, boolean admissionInvoice) {
		AcademicYearGuard.requireOpen(assignment.getStudentEnrollment().getAcademicYear(), "generating an invoice");
		if (assignment.getStatus() != StudentFeeAssignmentStatus.ACTIVE) {
			throw new IllegalStateException("Fee assignment " + assignment.getId() + " is not ACTIVE, cannot invoice");
		}
		if (!installment.getFeeStructure().getId().equals(assignment.getFeeStructure().getId())) {
			throw new InvalidRequestException("Installment does not belong to the assignment's fee structure");
		}
		invoiceRepository.findByStudentFeeAssignmentIdAndFeeStructureInstallmentId(assignment.getId(), installment.getId())
				.ifPresent(existing -> {
					throw new IllegalStateException("Invoice already generated for installment " + installment.getId());
				});

		BigDecimal totalAmount = installment.getAmount()
				.multiply(assignment.getEffectiveAmount())
				.divide(assignment.getBaseAmount(), 2, RoundingMode.HALF_UP);

		AcademicYear academicYear = assignment.getStudentEnrollment().getAcademicYear();
		String invoiceNumber = nextDocumentNumber(academicYear, FeeDocumentType.INVOICE);
		return invoiceRepository.save(
				new Invoice(academicYear, assignment, installment, invoiceNumber, totalAmount, installment.getDueDate(), admissionInvoice));
	}

	/** Sum of allocations must exactly equal the payment amount - no partially-allocated or over-allocated payments. */
	@Transactional
	public Payment recordPayment(AcademicYear academicYear, BigDecimal amount, PaymentMethod paymentMethod,
			LocalDate paymentDate, String remarks, List<AllocationInput> allocations) {
		return recordPayment(academicYear, amount, paymentMethod, paymentDate, remarks, allocations, null);
	}

	@Transactional
	public Payment recordPayment(AcademicYear academicYear, BigDecimal amount, PaymentMethod paymentMethod, LocalDate paymentDate,
			String remarks, List<AllocationInput> allocations, String paymentReference) {
		return recordPayment(academicYear, amount, paymentMethod, paymentDate, remarks, allocations, paymentReference, null);
	}

	@Transactional
	public Payment recordPayment(AcademicYear academicYear, BigDecimal amount, PaymentMethod paymentMethod, LocalDate paymentDate,
			String remarks, List<AllocationInput> allocations, String paymentReference, String paymentBankName) {
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("A payment amount must be greater than zero");
		}
		if (paymentDate == null) {
			throw new InvalidRequestException("A payment date is required");
		}
		if (paymentDate.isAfter(LocalDate.now())) {
			throw new InvalidRequestException("A payment cannot be dated in the future");
		}
		if (allocations == null || allocations.isEmpty()) {
			throw new InvalidRequestException("A payment must be allocated to at least one invoice");
		}
		if (allocations.stream().anyMatch(a -> a.invoiceId() == null || a.amount() == null || a.amount().signum() <= 0)) {
			throw new InvalidRequestException("Every allocation needs an invoice and an amount greater than zero");
		}
		if (paymentMethod == PaymentMethod.CHEQUE
				&& (paymentReference == null || paymentReference.isBlank() || paymentBankName == null || paymentBankName.isBlank())) {
			throw new InvalidRequestException("A cheque payment needs both a cheque number and a bank name");
		}
		BigDecimal allocatedTotal = allocations.stream().map(AllocationInput::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
		if (allocatedTotal.compareTo(amount) != 0) {
			throw new InvalidRequestException("Allocated amount (" + allocatedTotal + ") must equal the payment amount (" + amount + ")");
		}

		// Enrollment first, then invoices in id order - the one lock order everything that touches admission invoices follows.
		List<Long> admissionEnrollmentIds =
				lockAdmissionEnrollments(allocations.stream().map(AllocationInput::invoiceId).toList());

		String receiptNumber = nextDocumentNumber(academicYear, FeeDocumentType.PAYMENT);
		Payment payment = paymentRepository.save(
				new Payment(academicYear, receiptNumber, amount, paymentMethod, paymentDate, remarks, paymentReference, paymentBankName));

		// Lock in a stable (id) order so two payments touching the same pair of invoices can't deadlock.
		List<AllocationInput> ordered = allocations.stream().sorted(Comparator.comparing(AllocationInput::invoiceId)).toList();
		for (AllocationInput input : ordered) {
			Invoice invoice = lockInvoice(input.invoiceId());
			paymentAllocationRepository.save(new PaymentAllocation(payment, invoice, input.amount()));
			invoice.applyPayment(input.amount());
			invoiceRepository.save(invoice);
		}
		recalculateAdmissionClearance(admissionEnrollmentIds);
		audit("Payment", payment.getId(), "PAYMENT_RECORDED", null, amount);
		return payment;
	}

	/**
	 * Reverses every allocation's effect on its invoice's amountPaid - never deletes the payment or its allocations.
	 * Only cheque and bank-transfer payments can bounce; anything else is cancelled instead.
	 */
	@Transactional
	public Payment bouncePayment(Payment unlocked) {
		Payment payment = lockPaymentAndInvoices(unlocked.getId());
		if (payment.getPaymentMethod() != PaymentMethod.CHEQUE && payment.getPaymentMethod() != PaymentMethod.BANK_TRANSFER) {
			throw new InvalidRequestException("Only a cheque or bank transfer payment can be marked bounced; cancel the payment instead");
		}
		payment.markBounced();
		reverseAllocations(payment);
		Payment saved = paymentRepository.save(payment);
		audit("Payment", saved.getId(), "PAYMENT_BOUNCED", null, saved.getAmount());
		return saved;
	}

	/**
	 * Cancels a CLEARED payment entered by mistake: reverses its allocations (net of any refunds already made) and
	 * marks it CANCELLED, keeping the receipt number (never reused). Any method is allowed, including ONLINE - but
	 * cancelling a gateway payment only reverses the books; it does NOT return money to the payer.
	 */
	@Transactional
	public Payment cancelPayment(Payment unlocked, String reason, Long approvedBy) {
		requireReasonAndApprover(reason, approvedBy);
		String trimmed = reason.trim();
		if (trimmed.length() > 500) {
			throw new InvalidRequestException("The cancellation reason must be at most 500 characters");
		}
		Payment payment = lockPaymentAndInvoices(unlocked.getId());
		if (payment.getStatus() != PaymentStatus.CLEARED) {
			throw new InvalidRequestException("Only a cleared payment can be cancelled (this one is " + payment.getStatus() + ")");
		}
		payment.markCancelled(trimmed, approvedBy, TenantContext.getActorId(), Instant.now());
		reverseAllocations(payment);
		Payment saved = paymentRepository.save(payment);
		audit("Payment", saved.getId(), "PAYMENT_CANCELLED", null, saved.getAmount());
		return saved;
	}

	/**
	 * Every way of taking a payment back starts here, before anything else is read: the payment row first, so two of them
	 * cannot run on one payment at once, then its invoices, so a payment arriving on one of them is not overwritten.
	 * The admission enrollments go before the invoices to keep the lock order a payment uses (they are only locked: a
	 * reversal never reverts a CLEARED student).
	 */
	private Payment lockPaymentAndInvoices(Long paymentId) {
		Payment payment = paymentRepository.findByIdForUpdate(paymentId)
				.orElseThrow(() -> new IllegalArgumentException("No payment with id " + paymentId));
		List<Long> invoiceIds = paymentAllocationRepository.findInvoiceIdsByPaymentId(paymentId).stream().distinct().toList();
		lockAdmissionEnrollments(invoiceIds);
		invoiceIds.forEach(this::lockInvoice);
		return payment;
	}

	/** The caller holds the locks of {@link #lockPaymentAndInvoices}. */
	private void reverseAllocations(Payment payment) {
		heldByInvoice(payment.getId()).forEach((invoice, amount) -> {
			invoice.reversePayment(amount);
			invoiceRepository.save(invoice);
		});
	}

	/**
	 * A cleared payment that still holds money for one student. {@code remaining} is what it holds for that student,
	 * {@code paymentRemaining} what it holds in all - more when one payment also covered a sibling ({@code shared}).
	 */
	public record HeldPayment(Payment payment, BigDecimal remaining, BigDecimal paymentRemaining, boolean shared) {
	}

	/** One student's payments that can still be refunded or cancelled, newest first. */
	@Transactional(readOnly = true)
	public List<HeldPayment> heldPayments(Long studentEnrollmentId) {
		Map<Long, Payment> payments = new LinkedHashMap<>();
		for (PaymentAllocation a : paymentAllocationRepository.findByInvoice_StudentFeeAssignment_StudentEnrollmentId(studentEnrollmentId)) {
			if (a.getPayment().getStatus() == PaymentStatus.CLEARED) {
				payments.putIfAbsent(a.getPayment().getId(), a.getPayment());
			}
		}
		List<HeldPayment> held = new ArrayList<>();
		for (Payment payment : payments.values()) {
			BigDecimal mine = BigDecimal.ZERO;
			BigDecimal all = BigDecimal.ZERO;
			boolean shared = false;
			for (Map.Entry<Invoice, BigDecimal> entry : heldByInvoice(payment.getId()).entrySet()) {
				all = all.add(entry.getValue());
				if (belongsTo(entry.getKey(), studentEnrollmentId)) {
					mine = mine.add(entry.getValue());
				} else {
					shared = true;
				}
			}
			if (mine.signum() > 0) {
				held.add(new HeldPayment(payment, mine, all, shared));
			}
		}
		held.sort(Comparator.comparing((HeldPayment h) -> h.payment().getPaymentDate()).thenComparing(h -> h.payment().getId()).reversed());
		return held;
	}

	/**
	 * Refunds everything a payment still holds for one student, one refund per invoice it paid, all or nothing.
	 * {@code expectedAmount} is what the user was shown: if it no longer matches, nothing is refunded. The payment is locked
	 * before anything is read, so repeating the request cannot refund twice.
	 */
	@Transactional
	public List<Refund> refundInFull(Long paymentId, Long studentEnrollmentId, BigDecimal expectedAmount, String reason, Long approvedBy,
			LocalDate refundDate, boolean stillOwed) {
		Payment payment = lockPaymentAndInvoices(paymentId);
		Map<Invoice, BigDecimal> held = heldByInvoice(paymentId);
		held.keySet().removeIf(invoice -> !belongsTo(invoice, studentEnrollmentId));
		BigDecimal total = held.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
		if (total.signum() == 0) {
			throw new InvalidRequestException("This payment holds nothing to refund for this student");
		}
		if (total.compareTo(expectedAmount) != 0) {
			throw new InvalidRequestException("This payment has changed since the page was opened. Reload the page and check the amount");
		}
		List<Refund> refunds = new ArrayList<>();
		held.forEach((invoice, amount) -> refunds.add(
				recordRefund(payment, invoice, amount, reason, approvedBy, refundDate, null, null, stillOwed)));
		return refunds;
	}

	/** What a payment still holds per invoice (allocated less refunded), leaving out invoices with nothing left; invoice id order. */
	private Map<Invoice, BigDecimal> heldByInvoice(Long paymentId) {
		Map<Long, BigDecimal> refunded = refundRepository.findByPaymentId(paymentId).stream()
				.collect(Collectors.groupingBy(r -> r.getInvoice().getId(), Collectors.reducing(BigDecimal.ZERO, Refund::getAmount, BigDecimal::add)));
		Map<Invoice, BigDecimal> held = new TreeMap<>(Comparator.comparing(Invoice::getId));
		for (PaymentAllocation a : paymentAllocationRepository.findByPaymentId(paymentId)) {
			held.merge(a.getInvoice(), a.getAllocatedAmount(), BigDecimal::add);
		}
		held.replaceAll((invoice, amount) -> amount.subtract(refunded.getOrDefault(invoice.getId(), BigDecimal.ZERO)));
		held.values().removeIf(amount -> amount.signum() <= 0);
		return held;
	}

	private static boolean belongsTo(Invoice invoice, Long studentEnrollmentId) {
		return invoice.getStudentFeeAssignment().getStudentEnrollment().getId().equals(studentEnrollmentId);
	}

	/** A refund the student still owes: the invoice becomes unpaid by that amount. */
	@Transactional
	public Refund recordRefund(Payment payment, Invoice invoice, BigDecimal amount, String reason, Long approvedBy, LocalDate refundDate,
			String proofFileReference, String proofFileName) {
		return recordRefund(payment, invoice, amount, reason, approvedBy, refundDate, proofFileReference, proofFileName, true);
	}

	/**
	 * With {@code stillOwed} false the invoice's total is reduced by the refunded amount as well (recorded as an Adjustment),
	 * so what the student owes stays as it was before the refund. That is also why admission clearance needs no recalculation.
	 */
	@Transactional
	public Refund recordRefund(Payment unlocked, Invoice invoice, BigDecimal amount, String reason, Long approvedBy, LocalDate refundDate,
			String proofFileReference, String proofFileName, boolean stillOwed) {
		requireReasonAndApprover(reason, approvedBy);
		if (reason.length() > 500) {
			throw new InvalidRequestException("The refund reason must be at most 500 characters");
		}
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("A refund amount must be greater than zero");
		}
		Payment payment = lockPaymentAndInvoices(unlocked.getId());
		if (payment.getStatus() != PaymentStatus.CLEARED) {
			throw new InvalidRequestException("A " + payment.getStatus().name().toLowerCase() + " payment cannot be refunded");
		}
		BigDecimal paidToInvoice = paymentAllocationRepository.findByPaymentId(payment.getId()).stream()
				.filter(a -> a.getInvoice().getId().equals(invoice.getId()))
				.map(PaymentAllocation::getAllocatedAmount)
				.reduce(BigDecimal.ZERO, BigDecimal::add);
		if (paidToInvoice.signum() == 0) {
			throw new InvalidRequestException("Payment " + payment.getId() + " did not pay invoice " + invoice.getId());
		}
		BigDecimal alreadyRefunded = refundRepository.findByPaymentId(payment.getId()).stream()
				.filter(r -> r.getInvoice().getId().equals(invoice.getId()))
				.map(Refund::getAmount)
				.reduce(BigDecimal.ZERO, BigDecimal::add);
		if (amount.compareTo(paidToInvoice.subtract(alreadyRefunded)) > 0) {
			throw new InvalidRequestException("Refund " + amount + " exceeds what this payment still holds for the invoice ("
					+ paidToInvoice.subtract(alreadyRefunded) + ")");
		}
		Invoice locked = lockInvoice(invoice.getId());
		locked.reversePayment(amount);
		if (!stillOwed) {
			locked.applyAdjustment(amount.negate());
		}
		invoiceRepository.save(locked);
		Refund refund = refundRepository.save(new Refund(payment, locked, amount, reason, approvedBy, refundDate, proofFileReference, proofFileName));
		audit("Refund", refund.getId(), "PAYMENT_REFUNDED", null, amount);
		if (!stillOwed) {
			Adjustment adjustment = adjustmentRepository.save(
					new Adjustment(locked, amount.negate(), reason, approvedBy, refundDate, proofFileReference, proofFileName));
			audit("Adjustment", adjustment.getId(), "INVOICE_ADJUSTED", null, amount.negate());
		}
		return refund;
	}

	/** Manual correction to what's owed on an invoice - amount may be positive or negative. Per #131. */
	@Transactional
	public Adjustment recordAdjustment(Invoice invoice, BigDecimal amount, String reason, Long approvedBy, LocalDate adjustmentDate,
			String proofFileReference, String proofFileName) {
		requireReasonAndApprover(reason, approvedBy);
		if (amount == null || amount.signum() == 0) {
			throw new InvalidRequestException("An adjustment amount cannot be zero");
		}
		List<Long> admissionEnrollmentIds = lockAdmissionEnrollments(List.of(invoice.getId()));
		Invoice locked = lockInvoice(invoice.getId());
		locked.applyAdjustment(amount);
		invoiceRepository.save(locked);
		Adjustment adjustment = adjustmentRepository.save(
				new Adjustment(locked, amount, reason, approvedBy, adjustmentDate, proofFileReference, proofFileName));
		recalculateAdmissionClearance(admissionEnrollmentIds);
		audit("Adjustment", adjustment.getId(), "INVOICE_ADJUSTED", null, amount);
		return adjustment;
	}

	/** Forgives some or all of an already-issued invoice's outstanding balance. Per #131. */
	@Transactional
	public Waiver recordWaiver(Invoice invoice, BigDecimal amount, String reason, Long approvedBy, LocalDate waiverDate,
			String proofFileReference, String proofFileName) {
		requireReasonAndApprover(reason, approvedBy);
		if (amount == null || amount.signum() <= 0) {
			throw new InvalidRequestException("A waiver amount must be greater than zero");
		}
		List<Long> admissionEnrollmentIds = lockAdmissionEnrollments(List.of(invoice.getId()));
		Invoice locked = lockInvoice(invoice.getId());
		locked.applyWaiver(amount);
		invoiceRepository.save(locked);
		Waiver waiver = waiverRepository.save(new Waiver(locked, amount, reason, approvedBy, waiverDate, proofFileReference, proofFileName));
		recalculateAdmissionClearance(admissionEnrollmentIds);
		audit("Waiver", waiver.getId(), "INVOICE_WAIVED", null, amount);
		return waiver;
	}

	/** Locks (in id order) the enrollments behind any admission invoices among {@code invoiceIds}; empty when the
	 * clearance feature is not wired in or none of the invoices is an admission invoice. */
	private List<Long> lockAdmissionEnrollments(List<Long> invoiceIds) {
		return admissionFeeClearanceService == null ? List.of() : admissionFeeClearanceService.lockEnrollmentsOf(invoiceIds);
	}

	private void recalculateAdmissionClearance(List<Long> enrollmentIds) {
		if (admissionFeeClearanceService != null && !enrollmentIds.isEmpty()) {
			admissionFeeClearanceService.recalculate(enrollmentIds);
		}
	}

	private Invoice lockInvoice(Long invoiceId) {
		return invoiceRepository.findByIdForUpdate(invoiceId)
				.orElseThrow(() -> new IllegalArgumentException("No invoice with id " + invoiceId));
	}

	/** Atomic per-(organisation, academicYear, documentType) sequence - never SELECT MAX()+1.
	 * Format is org-configurable (#142); see OrganisationBranding.invoiceNumberFormat/receiptNumberFormat. */
	private String nextDocumentNumber(AcademicYear academicYear, FeeDocumentType documentType) {
		ensureCounterExists(academicYear, documentType);
		FeeDocumentCounter counter = feeDocumentCounterRepository
				.findByAcademicYearIdAndDocumentType(academicYear.getId(), documentType)
				.orElseGet(() -> feeDocumentCounterRepository.save(new FeeDocumentCounter(academicYear, documentType)));
		long number = counter.consumeNext();
		feeDocumentCounterRepository.save(counter);

		Optional<OrganisationBranding> branding = organisationBrandingRepository.findById(TenantContext.getOrganisationId());
		String defaultTemplate =
				documentType == FeeDocumentType.INVOICE ? OrganisationBranding.DEFAULT_INVOICE_NUMBER_FORMAT : OrganisationBranding.DEFAULT_RECEIPT_NUMBER_FORMAT;
		String template = branding
				.map(b -> documentType == FeeDocumentType.INVOICE ? b.getInvoiceNumberFormat() : b.getReceiptNumberFormat())
				.orElse(defaultTemplate);
		return DocumentNumberFormatter.format(template, number, academicYear.getName(), academicYear.getStartDate().getYear());
	}

	/** Creates the counter row outside this transaction so the locking read below never has to
	 * lock a missing row - see FeeDocumentCounterInitializer for the deadlock that avoids. */
	private void ensureCounterExists(AcademicYear academicYear, FeeDocumentType documentType) {
		if (counterInitializer == null
				|| feeDocumentCounterRepository.existsByAcademicYearIdAndDocumentType(academicYear.getId(), documentType)) {
			return;
		}
		try {
			counterInitializer.create(academicYear, documentType);
		} catch (DataIntegrityViolationException alreadyCreatedConcurrently) {
			// another request created it first - the row exists, which is all we need
		}
	}

	private BigDecimal normalizeDiscount(BigDecimal discountAmount) {
		return discountAmount == null ? BigDecimal.ZERO : discountAmount;
	}

	private void requireValidDiscount(BigDecimal discount, BigDecimal baseAmount, String discountReason, Long approvedBy) {
		if (discount.signum() < 0) {
			throw new InvalidRequestException("A discount cannot be negative");
		}
		if (discount.compareTo(baseAmount) > 0) {
			throw new InvalidRequestException("A discount cannot be larger than the fee amount (" + baseAmount + ")");
		}
		if (discount.signum() > 0 && (discountReason == null || discountReason.isBlank() || approvedBy == null)) {
			throw new InvalidRequestException("A discount requires both a reason and an approver");
		}
	}

	private static void requireReasonAndApprover(String reason, Long approvedBy) {
		if (reason == null || reason.isBlank()) {
			throw new InvalidRequestException("A reason is required");
		}
		if (approvedBy == null) {
			throw new InvalidRequestException("An approver is required");
		}
	}

	public record InstallmentInput(int installmentNumber, LocalDate dueDate, BigDecimal amount) {
	}

	public record AllocationInput(Long invoiceId, BigDecimal amount) {
	}
}
