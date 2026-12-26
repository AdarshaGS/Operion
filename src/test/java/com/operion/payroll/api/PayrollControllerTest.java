package com.operion.payroll.api;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.operion.common.InvalidRequestException;
import com.operion.payroll.PayrollRun;
import com.operion.payroll.PayrollRunRepository;
import com.operion.payroll.PayrollRunStatus;
import com.operion.payroll.PayrollService;
import com.operion.payroll.PaymentMode;
import com.operion.payroll.PayslipLineRepository;
import com.operion.payroll.PayslipRepository;
import org.junit.jupiter.api.Test;

class PayrollControllerTest {

	private final PayrollService service = mock(PayrollService.class);
	private final PayrollRunRepository runRepository = mock(PayrollRunRepository.class);
	private final PayrollController controller = new PayrollController(service, runRepository, mock(PayslipRepository.class),
			mock(PayslipLineRepository.class));

	private PayrollRun run() {
		PayrollRun run = mock(PayrollRun.class);
		when(run.getId()).thenReturn(1L);
		when(run.getPayYear()).thenReturn(2026);
		when(run.getPayMonth()).thenReturn(3);
		when(run.getStatus()).thenReturn(PayrollRunStatus.FINALIZED);
		when(runRepository.findById(1L)).thenReturn(Optional.of(run));
		when(service.payslipsOf(run)).thenReturn(List.of());
		return run;
	}

	@Test
	void historicalMarkPaidRejectsAModeOrReferencePrefix() {
		run();
		LocalDate paidOn = LocalDate.of(2026, 4, 2);
		assertThatThrownBy(() -> controller.markRunPaid(1L, new MarkRunPaidRequest(paidOn, PaymentMode.CASH, null, true)))
				.isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> controller.markRunPaid(1L, new MarkRunPaidRequest(paidOn, null, "APR", true)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void historicalMarkPaidWithoutModeOrPrefixIsAccepted() {
		PayrollRun run = run();
		LocalDate paidOn = LocalDate.of(2026, 4, 2);
		controller.markRunPaid(1L, new MarkRunPaidRequest(paidOn, null, null, true));
		verify(service).markHistoricalPaid(run, paidOn);
	}
}
