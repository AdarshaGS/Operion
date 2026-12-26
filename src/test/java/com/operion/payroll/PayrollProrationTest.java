package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

import org.junit.jupiter.api.Test;

class PayrollProrationTest {

	private static final YearMonth MARCH = YearMonth.of(2026, 3);
	private static final LocalDate OLD = LocalDate.of(2020, 1, 1);

	@Test
	void fullMonthIsNotProrated() {
		PayrollProration.Days days = PayrollProration.daysFor(MARCH, OLD, null);
		assertThat(days.calendarDays()).isEqualTo(31);
		assertThat(days.payableDays()).isEqualByComparingTo("31");
		assertThat(days.prorated()).isFalse();
		assertThat(PayrollProration.prorate(new BigDecimal("1234.56"), days)).isEqualByComparingTo("1234.56");
	}

	@Test
	void joiningMidMonthCountsFromTheJoiningDayInclusive() {
		assertThat(PayrollProration.daysFor(MARCH, LocalDate.of(2026, 3, 11), null).payableDays()).isEqualByComparingTo("21");
		assertThat(PayrollProration.daysFor(MARCH, LocalDate.of(2026, 3, 31), null).payableDays()).isEqualByComparingTo("1");
	}

	@Test
	void leavingMidMonthCountsThroughTheLeavingDayInclusive() {
		assertThat(PayrollProration.daysFor(MARCH, OLD, LocalDate.of(2026, 3, 10)).payableDays()).isEqualByComparingTo("10");
		assertThat(PayrollProration.daysFor(MARCH, OLD, LocalDate.of(2026, 3, 31)).prorated()).isFalse();
	}

	@Test
	void joiningAndLeavingInTheSameMonth() {
		assertThat(PayrollProration.daysFor(MARCH, LocalDate.of(2026, 3, 5), LocalDate.of(2026, 3, 14)).payableDays())
				.isEqualByComparingTo("10");
	}

	@Test
	void leapFebruaryHasTwentyNineDays() {
		YearMonth feb = YearMonth.of(2028, 2);
		PayrollProration.Days days = PayrollProration.daysFor(feb, LocalDate.of(2028, 2, 15), null);
		assertThat(days.calendarDays()).isEqualTo(29);
		assertThat(days.payableDays()).isEqualByComparingTo("15");
		assertThat(PayrollProration.daysFor(YearMonth.of(2026, 2), OLD, null).calendarDays()).isEqualTo(28);
	}

	@Test
	void amountsRoundHalfUpToTwoPlaces() {
		PayrollProration.Days days = PayrollProration.daysFor(MARCH, LocalDate.of(2026, 3, 11), null);
		// 1000 x 21 / 31 = 677.419... -> 677.42; 0.50 x 21 / 31 = 0.3387 -> 0.34
		assertThat(PayrollProration.prorate(new BigDecimal("1000.00"), days)).isEqualByComparingTo("677.42");
		assertThat(PayrollProration.prorate(new BigDecimal("0.50"), days)).isEqualByComparingTo("0.34");
	}

	@Test
	void employedDuringChecksBothEnds() {
		assertThat(PayrollProration.employedDuring(MARCH, LocalDate.of(2026, 4, 1), null)).isFalse();
		assertThat(PayrollProration.employedDuring(MARCH, OLD, LocalDate.of(2026, 2, 28))).isFalse();
		assertThat(PayrollProration.employedDuring(MARCH, OLD, LocalDate.of(2026, 3, 1))).isTrue();
		assertThat(PayrollProration.employedDuring(MARCH, LocalDate.of(2026, 3, 31), null)).isTrue();
	}
}
