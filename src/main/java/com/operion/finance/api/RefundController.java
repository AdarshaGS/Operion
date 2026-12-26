package com.operion.finance.api;

import java.util.List;

import com.operion.authorization.PermissionChecker;
import com.operion.authorization.RequirePermission;
import com.operion.common.TenantContext;
import com.operion.finance.FeeService;
import com.operion.finance.Invoice;
import com.operion.finance.InvoiceRepository;
import com.operion.finance.Payment;
import com.operion.finance.PaymentRepository;
import com.operion.finance.Refund;
import com.operion.finance.RefundRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/fees/refunds")
public class RefundController {

	private final FeeService feeService;
	private final PaymentRepository paymentRepository;
	private final InvoiceRepository invoiceRepository;
	private final RefundRepository refundRepository;
	private final FeeApproverPolicy feeApproverPolicy;
	private final PermissionChecker permissionChecker;

	public RefundController(FeeService feeService, PaymentRepository paymentRepository, InvoiceRepository invoiceRepository,
			RefundRepository refundRepository, FeeApproverPolicy feeApproverPolicy, PermissionChecker permissionChecker) {
		this.permissionChecker = permissionChecker;
		this.feeApproverPolicy = feeApproverPolicy;
		this.feeService = feeService;
		this.paymentRepository = paymentRepository;
		this.invoiceRepository = invoiceRepository;
		this.refundRepository = refundRepository;
	}

	@GetMapping
	@RequirePermission("FEE_VIEW")
	public List<RefundResponse> list(@RequestParam Long studentEnrollmentId) {
		return refundRepository.findByInvoice_StudentFeeAssignment_StudentEnrollmentIdOrderByRefundDateAscIdAsc(studentEnrollmentId).stream()
				.map(RefundResponse::from)
				.toList();
	}

	@PostMapping
	@RequirePermission("FEE_REFUND_APPROVE")
	public RefundResponse record(@RequestBody RecordRefundRequest request) {
		RequestChecks.required(request.paymentId(), "paymentId");
		RequestChecks.required(request.invoiceId(), "invoiceId");
		Payment payment = paymentRepository.findById(request.paymentId())
				.orElseThrow(() -> new IllegalArgumentException("No payment with id " + request.paymentId()));
		Invoice invoice = invoiceRepository.findById(request.invoiceId())
				.orElseThrow(() -> new IllegalArgumentException("No invoice with id " + request.invoiceId()));

		requireAdjustmentPermissionUnless(!Boolean.FALSE.equals(request.stillOwed()));
		feeApproverPolicy.requireEligible(request.approvedBy());
		Refund refund = feeService.recordRefund(payment, invoice, request.amount(), request.reason(), request.approvedBy(),
				request.refundDate(), request.proofFileReference(), request.proofFileName(), !Boolean.FALSE.equals(request.stillOwed()));
		return RefundResponse.from(refund);
	}

	/** Refunds everything the payment still holds for the student, across all the invoices it paid. */
	@PostMapping("/full")
	@RequirePermission("FEE_REFUND_APPROVE")
	public List<RefundResponse> refundInFull(@RequestBody RefundInFullRequest request) {
		RequestChecks.required(request.paymentId(), "paymentId");
		RequestChecks.required(request.studentEnrollmentId(), "studentEnrollmentId");
		RequestChecks.required(request.expectedAmount(), "expectedAmount");
		RequestChecks.required(request.refundDate(), "refundDate");
		RequestChecks.required(request.stillOwed(), "stillOwed");
		requireAdjustmentPermissionUnless(request.stillOwed());
		feeApproverPolicy.requireEligible(request.approvedBy());
		return feeService.refundInFull(request.paymentId(), request.studentEnrollmentId(), request.expectedAmount(), request.reason(),
				request.approvedBy(), request.refundDate(), request.stillOwed()).stream().map(RefundResponse::from).toList();
	}

	/** A refund that is no longer owed also reduces the invoice, which on its own needs FEE_ADJUSTMENT_MANAGE. */
	private void requireAdjustmentPermissionUnless(boolean stillOwed) {
		if (!stillOwed) {
			permissionChecker.requireAll(TenantContext.getActorId(), List.of("FEE_ADJUSTMENT_MANAGE"),
					"Reducing an invoice along with a refund needs permission to adjust invoices");
		}
	}
}
