package com.operion.payroll.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;

import com.operion.common.InvalidRequestException;
import com.operion.payroll.TdsService;
import org.junit.jupiter.api.Test;

import static org.mockito.Mockito.mock;

class PayrollRequestParamsTest {

	@Test
	void financialYearMustBeBetween2000And2100() {
		assertThat(PayrollRequestParams.financialYear(2026)).isEqualTo(2026);
		assertThatThrownBy(() -> PayrollRequestParams.financialYear(1999)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PayrollRequestParams.financialYear(2101)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PayrollRequestParams.financialYear(null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PayrollRequestParams.financialYear(-5)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void asOfIsAnOptionalIsoDateInRange() {
		assertThat(PayrollRequestParams.asOf(null)).isNull();
		assertThat(PayrollRequestParams.asOf(" ")).isNull();
		assertThat(PayrollRequestParams.asOf("2026-03-01")).isEqualTo(LocalDate.of(2026, 3, 1));
		assertThatThrownBy(() -> PayrollRequestParams.asOf("03/01/2026")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("yyyy-mm-dd");
		assertThatThrownBy(() -> PayrollRequestParams.asOf("1900-01-01")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> PayrollRequestParams.asOf("9999-12-01")).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	void tdsControllerRejectsABadRegimeYearAndDate() {
		TdsController controller = new TdsController(mock(TdsService.class));

		assertThatThrownBy(() -> controller.getSlabs(2026, "MIXED")).isInstanceOf(InvalidRequestException.class)
				.hasMessageContaining("NEW or OLD");
		assertThatThrownBy(() -> controller.getSlabs(1850, "NEW")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> controller.getSettings("not-a-date")).isInstanceOf(InvalidRequestException.class);
	}
}
