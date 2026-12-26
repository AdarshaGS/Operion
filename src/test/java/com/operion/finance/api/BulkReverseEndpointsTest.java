package com.operion.finance.api;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import com.operion.authorization.AuthorizationDeniedException;
import com.operion.authorization.OrganisationMembershipRepository;
import com.operion.authorization.PermissionChecker;
import com.operion.common.TenantContext;
import com.operion.finance.FeeService;
import com.operion.finance.FeeService.HeldPayment;
import com.operion.finance.Payment;
import com.operion.finance.PaymentMethod;
import com.operion.finance.PaymentRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** The bulk refund and bulk cancel pages call these by URL; "held" must not be read as a payment id. */
class BulkReverseEndpointsTest {

	private final FeeService feeService = mock(FeeService.class);
	private final PaymentRepository paymentRepository = mock(PaymentRepository.class);
	private final FeeApproverPolicy approverPolicy = mock(FeeApproverPolicy.class);
	private final OrganisationMembershipRepository memberships = mock(OrganisationMembershipRepository.class);
	private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
			new PaymentController(feeService, paymentRepository, null, null, null, approverPolicy),
			new RefundController(feeService, paymentRepository, null, null, approverPolicy, new PermissionChecker(memberships))).build();

	@BeforeEach
	void signIn() {
		TenantContext.set(1L, 42L);
	}

	@AfterEach
	void signOut() {
		TenantContext.clear();
	}

	@Test
	void heldListsTheStudentsPayments() throws Exception {
		Payment payment = mock(Payment.class);
		when(payment.getId()).thenReturn(7L);
		when(payment.getPaymentMethod()).thenReturn(PaymentMethod.CASH);
		when(feeService.heldPayments(200L))
				.thenReturn(List.of(new HeldPayment(payment, new BigDecimal("300"), new BigDecimal("500"), true)));

		mvc.perform(get("/api/v1/fees/payments/held").param("studentEnrollmentId", "200"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].paymentId").value(7))
				.andExpect(jsonPath("$[0].remaining").value(300))
				.andExpect(jsonPath("$[0].paymentRemaining").value(500))
				.andExpect(jsonPath("$[0].shared").value(true));
		verifyNoInteractions(paymentRepository);
	}

	@Test
	void fullRefundPassesOnWhatWasSent() throws Exception {
		when(memberships.findActivePermissionCodesForUser(42L)).thenReturn(Set.of("FEE_REFUND_APPROVE", "FEE_ADJUSTMENT_MANAGE"));
		when(feeService.refundInFull(any(), any(), any(), any(), any(), any(), eq(false))).thenReturn(List.of());

		mvc.perform(post("/api/v1/fees/refunds/full").contentType(MediaType.APPLICATION_JSON).content("""
				{"paymentId":7,"studentEnrollmentId":200,"expectedAmount":300,"reason":"Left","approvedBy":4,"refundDate":"2026-12-26","stillOwed":false}
				""")).andExpect(status().isOk());

		verify(approverPolicy).requireEligible(4L);
		verify(feeService).refundInFull(7L, 200L, new BigDecimal("300"), "Left", 4L, LocalDate.of(2026, 12, 26), false);
	}

	@Test
	void reducingTheInvoiceNeedsTheAdjustmentPermissionToo() {
		when(memberships.findActivePermissionCodesForUser(42L)).thenReturn(Set.of("FEE_REFUND_APPROVE"));
		RefundController controller = new RefundController(feeService, paymentRepository, null, null, approverPolicy, new PermissionChecker(memberships));
		LocalDate date = LocalDate.of(2026, 12, 26);

		assertThatThrownBy(() -> controller.refundInFull(new RefundInFullRequest(7L, 200L, new BigDecimal("300"), "Left", 4L, date, false)))
				.isInstanceOf(AuthorizationDeniedException.class);
		verifyNoInteractions(feeService);

		controller.refundInFull(new RefundInFullRequest(7L, 200L, new BigDecimal("300"), "Left", 4L, date, true));
		verify(feeService).refundInFull(7L, 200L, new BigDecimal("300"), "Left", 4L, date, true);
	}
}
