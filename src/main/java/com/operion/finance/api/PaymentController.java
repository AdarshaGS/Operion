package com.operion.finance.api;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.operion.authorization.RequirePermission;
import com.operion.common.InvalidRequestException;
import com.operion.finance.FeeService;
import com.operion.finance.FeeService.AllocationInput;
import com.operion.finance.Payment;
import com.operion.finance.PaymentAllocation;
import com.operion.finance.PaymentAllocationRepository;
import com.operion.finance.PaymentMethod;
import com.operion.finance.PaymentRepository;
import com.operion.finance.ReceiptService;
import com.operion.document.pdf.PdfResponses;
import org.springframework.http.ResponseEntity;
import com.operion.organisation.AcademicYear;
import com.operion.organisation.AcademicYearRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/fees/payments")
@RequirePermission("FEE_VIEW")
public class PaymentController {

	private final FeeService feeService;
	private final PaymentRepository paymentRepository;
	private final PaymentAllocationRepository paymentAllocationRepository;
	private final AcademicYearRepository academicYearRepository;
	private final ReceiptService receiptService;
	private final FeeApproverPolicy feeApproverPolicy;

	public PaymentController(FeeService feeService, PaymentRepository paymentRepository,
			PaymentAllocationRepository paymentAllocationRepository, AcademicYearRepository academicYearRepository,
			ReceiptService receiptService, FeeApproverPolicy feeApproverPolicy) {
		this.feeApproverPolicy = feeApproverPolicy;
		this.receiptService = receiptService;
		this.feeService = feeService;
		this.paymentRepository = paymentRepository;
		this.paymentAllocationRepository = paymentAllocationRepository;
		this.academicYearRepository = academicYearRepository;
	}

	@PostMapping
	@RequirePermission("FEE_COLLECT")
	public PaymentResponse record(@RequestBody RecordPaymentRequest request) {
		RequestChecks.required(request.academicYearId(), "academicYearId");
		RequestChecks.required(request.amount(), "amount");
		RequestChecks.required(request.paymentDate(), "paymentDate");
		RequestChecks.required(request.allocations(), "allocations");
		PaymentMethod method = parseMethod(request.paymentMethod());
		AcademicYear academicYear = academicYearRepository.findById(request.academicYearId())
				.orElseThrow(() -> new IllegalArgumentException("No academic year with id " + request.academicYearId()));

		List<AllocationInput> allocations = request.allocations().stream()
				.map(entry -> new AllocationInput(entry.invoiceId(), entry.amount()))
				.toList();

		Payment payment = feeService.recordPayment(academicYear, request.amount(), method,
				request.paymentDate(), request.remarks(), allocations, request.paymentReference(), request.paymentBankName());
		return PaymentResponse.from(payment);
	}

	@PostMapping("/{paymentId}/bounce")
	@RequirePermission("FEE_COLLECT")
	public PaymentResponse bounce(@PathVariable Long paymentId) {
		Payment payment = findPayment(paymentId);
		return PaymentResponse.from(feeService.bouncePayment(payment));
	}

	/** Voids a mistaken CLEARED payment. Reverses the books only - for an ONLINE/gateway payment no money is returned. */
	@PostMapping("/{paymentId}/cancel")
	@RequirePermission("FEE_PAYMENT_CANCEL")
	public PaymentResponse cancel(@PathVariable Long paymentId, @RequestBody CancelPaymentRequest request) {
		RequestChecks.required(request.approvedBy(), "approvedBy");
		Payment payment = findPayment(paymentId);
		feeApproverPolicy.requireEligible(request.approvedBy());
		return PaymentResponse.from(feeService.cancelPayment(payment, request.reason(), request.approvedBy()));
	}

	@GetMapping("/{paymentId}")
	public PaymentResponse get(@PathVariable Long paymentId) {
		return PaymentResponse.from(findPayment(paymentId));
	}

	/** The receipt as a PDF. The first office print is the original; later ones are marked DUPLICATE. */
	@GetMapping("/{paymentId}/receipt.pdf")
	public ResponseEntity<byte[]> receipt(@PathVariable Long paymentId) {
		ReceiptService.PreparedReceipt receipt = receiptService.prepare(paymentId, true);
		return PdfResponses.attachment(receiptService.renderPdf(receipt), "receipt-" + receipt.snapshot().receiptNumber());
	}

	/** A student's payment/receipt history (#133) - deduplicated across allocations, since
	 * a single payment can cover several of the student's invoices. */
	@GetMapping
	public List<PaymentResponse> list(@RequestParam Long studentEnrollmentId) {
		Map<Long, Payment> byId = new LinkedHashMap<>();
		for (PaymentAllocation allocation : paymentAllocationRepository.findByInvoice_StudentFeeAssignment_StudentEnrollmentId(studentEnrollmentId)) {
			byId.putIfAbsent(allocation.getPayment().getId(), allocation.getPayment());
		}
		return byId.values().stream()
				.sorted(Comparator.comparing(Payment::getPaymentDate).reversed())
				.map(PaymentResponse::from)
				.toList();
	}

	/** The student's payments that still hold money, for refunding or cancelling them. */
	@GetMapping("/held")
	public List<HeldPaymentResponse> held(@RequestParam Long studentEnrollmentId) {
		return feeService.heldPayments(studentEnrollmentId).stream().map(HeldPaymentResponse::from).toList();
	}

	private static PaymentMethod parseMethod(String value) {
		if (value == null || value.isBlank()) {
			throw new InvalidRequestException("paymentMethod is required");
		}
		try {
			return PaymentMethod.valueOf(value);
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException("Unknown payment method '" + value + "'");
		}
	}

	private Payment findPayment(Long paymentId) {
		return paymentRepository.findById(paymentId)
				.orElseThrow(() -> new IllegalArgumentException("No payment with id " + paymentId));
	}
}
