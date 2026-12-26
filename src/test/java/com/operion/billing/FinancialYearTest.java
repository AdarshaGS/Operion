package com.operion.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class FinancialYearTest {

	@Test
	void marchBelongsToPreviousStartYear() {
		assertThat(FinancialYear.of(LocalDate.of(2026, 3, 31))).isEqualTo("25-26");
		assertThat(FinancialYear.of(LocalDate.of(2026, 1, 1))).isEqualTo("25-26");
	}

	@Test
	void aprilStartsNewYear() {
		assertThat(FinancialYear.of(LocalDate.of(2026, 4, 1))).isEqualTo("26-27");
		assertThat(FinancialYear.of(LocalDate.of(2026, 12, 31))).isEqualTo("26-27");
	}

	@Test
	void centuryRollover() {
		assertThat(FinancialYear.of(LocalDate.of(2100, 3, 31))).isEqualTo("99-00");
		assertThat(FinancialYear.of(LocalDate.of(2099, 4, 1))).isEqualTo("99-00");
	}
}
