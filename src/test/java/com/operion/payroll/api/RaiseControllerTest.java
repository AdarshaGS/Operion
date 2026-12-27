package com.operion.payroll.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.operion.authorization.RequirePermission;
import com.operion.payroll.AppraisalRaiseService;
import com.operion.payroll.SalaryRaiseService;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import tools.jackson.databind.ObjectMapper;

/** Every raise endpoint needs PAYROLL_MANAGE, and the controllers pass the request through to the services untouched. */
class RaiseControllerTest {

	private final AppraisalRaiseService appraisal = mock(AppraisalRaiseService.class);
	private final SalaryRaiseService general = mock(SalaryRaiseService.class);

	private static void assertAllNeedPayrollManage(Class<?> controller) {
		int endpoints = 0;
		for (Method method : controller.getDeclaredMethods()) {
			if (method.isAnnotationPresent(GetMapping.class) || method.isAnnotationPresent(PostMapping.class)) {
				RequirePermission own = method.getAnnotation(RequirePermission.class);
				RequirePermission permission = own != null ? own : controller.getAnnotation(RequirePermission.class);
				assertThat(permission).as(method.getName()).isNotNull();
				assertThat(permission.value()).as(method.getName()).isEqualTo("PAYROLL_MANAGE");
				endpoints++;
			}
		}
		assertThat(endpoints).as("endpoints checked in " + controller.getSimpleName()).isPositive();
	}

	@Test
	void everyRaiseEndpointRequiresPayrollManage() {
		assertAllNeedPayrollManage(AppraisalRaiseController.class);
		assertAllNeedPayrollManage(SalaryRaiseController.class);
	}

	@Test
	void theAppraisalRaiseIsPassedThroughAndAnswersTheCount() {
		when(appraisal.apply(eq(7L), eq(LocalDate.of(2027, 6, 1)), eq(true), any())).thenReturn(2);
		AppraisalRaiseController controller = new AppraisalRaiseController(appraisal);

		RaiseAppliedResponse response = controller.apply(new AppraisalRaiseRequest(7L, LocalDate.of(2027, 6, 1), true,
				List.of(new AppraisalRaiseRequest.Row(1L, new BigDecimal("100"), new BigDecimal("110"), "why"),
						new AppraisalRaiseRequest.Row(2L, new BigDecimal("200"), new BigDecimal("220"), null))));

		assertThat(response.applied()).isEqualTo(2);
		verify(appraisal).apply(eq(7L), eq(LocalDate.of(2027, 6, 1)), eq(true), eq(List.of(
				new AppraisalRaiseService.Row(1L, new BigDecimal("100"), new BigDecimal("110"), "why"),
				new AppraisalRaiseService.Row(2L, new BigDecimal("200"), new BigDecimal("220"), null))));
	}

	@Test
	void theCandidatesJsonHasTheAgreedShape() throws Exception {
		AppraisalRaiseService.Candidate c = new AppraisalRaiseService.Candidate(1L, "Asha Rao", "E1", "Teacher", "All staff", 4.0, false,
				List.of("No score yet"), null, true, new BigDecimal("8"), new BigDecimal("30000"), LocalDate.of(2025, 6, 1), null);
		when(appraisal.candidates(7L, null)).thenReturn(new AppraisalRaiseService.Candidates(true, true, List.of(c)));

		String json = new ObjectMapper().writeValueAsString(new AppraisalRaiseController(appraisal).candidates(7L, null));

		assertThat(json).contains("\"closed\":true", "\"callerIsOwner\":true", "\"candidates\":[{", "\"personId\":1", "\"groupName\":\"All staff\"",
				"\"eligible\":false", "\"reasons\":[\"No score yet\"]", "\"blockedReason\":null", "\"raisePercent\":8", "\"currentBasic\":30000",
				"\"applied\":null");
	}

	@Test
	void theGeneralRaiseIsPassedThroughAndTheCandidatesAreMapped() {
		when(general.applyGeneral(any(), eq(LocalDate.of(2027, 6, 1)), eq(false))).thenReturn(1);
		when(general.candidates(3L)).thenReturn(List.of(new SalaryRaiseService.Candidate(5L, "Asha Rao", "E1", "Teacher", new BigDecimal("100"),
				LocalDate.of(2025, 6, 1), null)));
		SalaryRaiseController controller = new SalaryRaiseController(general);

		assertThat(controller.bulkRaise(new SalaryRaiseRequest(LocalDate.of(2027, 6, 1), null,
				List.of(new SalaryRaiseRequest.Row(5L, new BigDecimal("100"), new BigDecimal("120"))))).applied()).isEqualTo(1);
		assertThat(controller.candidates(3L)).singleElement().satisfies(c -> {
			assertThat(c.staffProfileId()).isEqualTo(5L);
			assertThat(c.blockedReason()).isNull();
		});
		verify(general).applyGeneral(eq(List.of(new SalaryRaiseService.Item(5L, new BigDecimal("100"), new BigDecimal("120")))), any(), eq(false));
	}
}
