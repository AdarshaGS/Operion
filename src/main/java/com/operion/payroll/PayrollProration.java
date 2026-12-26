package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Pure proration arithmetic for a payslip (no persistence), so later phases (unpaid-leave days, arrears)
 * can extend it. Payable days run from max(joining, first of month) to min(leaving, last of month), inclusive.
 * Choice: every earning line and every fixed deduction line is scaled by payableDays / calendarDays
 * (deductions follow earnings so a part-month payslip does not carry a full-month fixed deduction).
 */
public final class PayrollProration {

	/** payableDays is a decimal because unpaid half-days are subtracted from it (loss of pay, see {@link #minusUnpaid}). */
	public record Days(int calendarDays, BigDecimal payableDays) {

		public boolean prorated() {
			return payableDays.compareTo(BigDecimal.valueOf(calendarDays)) < 0;
		}

		/**
		 * Loss of pay: the days the person is paid for once unpaid days come off (never below 0). The proration factor
		 * stays payableDays / calendarDays, so earnings fall by exactly unpaid / calendarDays of the full month and
		 * no separate LOP deduction line is needed.
		 */
		public Days minusUnpaid(BigDecimal unpaidDays) {
			BigDecimal left = payableDays.subtract(unpaidDays).max(BigDecimal.ZERO).setScale(1, RoundingMode.HALF_UP);
			return new Days(calendarDays, left);
		}
	}

	private PayrollProration() {
	}

	/** True when the person was employed on at least one day of the month. */
	public static boolean employedDuring(YearMonth period, LocalDate joining, LocalDate leaving) {
		return !joining.isAfter(period.atEndOfMonth()) && (leaving == null || !leaving.isBefore(period.atDay(1)));
	}

	/** First day of the payable window: the later of joining and the 1st of the month. */
	public static LocalDate windowStart(YearMonth period, LocalDate joining) {
		return joining.isAfter(period.atDay(1)) ? joining : period.atDay(1);
	}

	/** Last day of the payable window: the earlier of leaving and the month end. */
	public static LocalDate windowEnd(YearMonth period, LocalDate leaving) {
		return leaving != null && leaving.isBefore(period.atEndOfMonth()) ? leaving : period.atEndOfMonth();
	}

	public static Days daysFor(YearMonth period, LocalDate joining, LocalDate leaving) {
		LocalDate start = windowStart(period, joining);
		LocalDate end = windowEnd(period, leaving);
		long payable = Math.max(0, end.toEpochDay() - start.toEpochDay() + 1);
		return new Days(period.lengthOfMonth(), BigDecimal.valueOf(payable).setScale(1, RoundingMode.UNNECESSARY));
	}

	private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

	/**
	 * The full-month amount of one structure line: the value itself for FLAT, value% of the (full monthly) basic for
	 * PERCENT_OF_BASIC. The single place this arithmetic lives - payslips and arrears both use it.
	 */
	public static BigDecimal monthlyAmount(CalculationBasis basis, BigDecimal basic, BigDecimal value) {
		return basis == CalculationBasis.PERCENT_OF_BASIC
				? basic.multiply(value).divide(HUNDRED, 2, RoundingMode.HALF_UP)
				: value.setScale(2, RoundingMode.HALF_UP);
	}

	/** amount x payableDays / calendarDays, rounded to 2 places HALF_UP; unchanged for a full month. */
	public static BigDecimal prorate(BigDecimal amount, Days days) {
		if (!days.prorated()) {
			return amount;
		}
		return amount.multiply(days.payableDays()).divide(BigDecimal.valueOf(days.calendarDays()), 2, RoundingMode.HALF_UP);
	}
}
