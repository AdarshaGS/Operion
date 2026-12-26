package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.List;

import org.junit.jupiter.api.Test;

class ArrearsCalculatorTest {

	private static final YearMonth APR = YearMonth.of(2026, 4);
	private static final YearMonth MAY = YearMonth.of(2026, 5);
	private static final YearMonth JUN = YearMonth.of(2026, 6);

	private static ArrearsCalculator.PaidMonth fullMonth(YearMonth month, String paid) {
		return new ArrearsCalculator.PaidMonth(month, month.lengthOfMonth(), BigDecimal.valueOf(month.lengthOfMonth()), new BigDecimal(paid));
	}

	private static List<ArrearsCalculator.StructureLine> housing(String value) {
		return List.of(new ArrearsCalculator.StructureLine(ComponentType.EARNING, CalculationBasis.FLAT, new BigDecimal(value)));
	}

	@Test
	void twoFullMonthsAreTheNewEarningsMinusWhatWasPaid() {
		// Old: basic 30000 + housing 5000 = 35000. New: basic 31000 + housing 5000 = 36000.
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY,
				List.of(fullMonth(APR, "35000.00"), fullMonth(MAY, "35000.00")));

		assertThat(result.total()).isEqualByComparingTo("2000.00");
		assertThat(result.payable()).isTrue();
		assertThat(result.label()).isEqualTo("Arrears (Apr\u2013May 2026)");
		assertThat(result.note()).isEqualTo("Apr 2026: 1,000.00; May 2026: 1,000.00");
	}

	@Test
	void aMonthWithUnpaidDaysOrProrationUsesThatPayslipsOwnPayableDays() {
		// April: 30 calendar days, 24 payable (6 unpaid). Paid 24/30 x 35000 = 28000. New 36000 x 24/30 = 28800.
		var april = new ArrearsCalculator.PaidMonth(APR, 30, new BigDecimal("24.0"), new BigDecimal("28000.00"));

		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, APR, List.of(april));

		assertThat(result.total()).isEqualByComparingTo("800.00");
		assertThat(result.label()).isEqualTo("Arrears (Apr 2026)");
	}

	@Test
	void percentOfBasicUsesTheNewBasicAndDeductionsAreIgnored() {
		// New basic 20000: earnings = 20000 + 10% of basic (2000) = 22000; the 12% deduction line does not count. Old paid 20000.
		var lines = List.of(new ArrearsCalculator.StructureLine(ComponentType.EARNING, CalculationBasis.PERCENT_OF_BASIC, BigDecimal.TEN),
				new ArrearsCalculator.StructureLine(ComponentType.DEDUCTION, CalculationBasis.PERCENT_OF_BASIC, BigDecimal.valueOf(12)));

		var result = ArrearsCalculator.calculate(new BigDecimal("20000"), lines, MAY, MAY, List.of(fullMonth(MAY, "20000.00")));

		assertThat(result.total()).isEqualByComparingTo("2000.00");
	}

	@Test
	void theBasicShareIsTheBasicDifferenceAloneAndUnknownWhenAPaidBasicIsMissing() {
		// Basic 30000 -> 31000 and housing 5000 -> 5500 (flat housing here: only the new total differs): total 1500, basic share 1000.
		var paid = new ArrearsCalculator.PaidMonth(APR, 30, BigDecimal.valueOf(30), new BigDecimal("35000.00"), new BigDecimal("30000.00"));
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5500"), APR, APR, List.of(paid));

		assertThat(result.total()).isEqualByComparingTo("1500.00");
		assertThat(result.basicShare()).isEqualByComparingTo("1000.00");

		var unknown = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5500"), APR, APR, List.of(fullMonth(APR, "35000.00")));
		assertThat(unknown.basicShare()).isNull();
	}

	@Test
	void negativeMonthsAreNettedAgainstPositiveOnes() {
		// April under-paid by 1000, May over-paid by 400: net 600.
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY,
				List.of(fullMonth(APR, "35000.00"), fullMonth(MAY, "36400.00")));

		assertThat(result.total()).isEqualByComparingTo("600.00");
		assertThat(result.note()).isEqualTo("Apr 2026: 1,000.00; May 2026: -400.00");
	}

	@Test
	void aNegativeTotalIsReportedAsNotPayable() {
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY,
				List.of(fullMonth(APR, "37000.00"), fullMonth(MAY, "36000.00")));

		assertThat(result.total()).isEqualByComparingTo("-1000.00");
		assertThat(result.payable()).isFalse();
	}

	@Test
	void monthsWithoutAPayslipOrOutsideTheRangeAreSkipped() {
		// No payslip for May; the June payslip is outside [Apr, May].
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY,
				List.of(fullMonth(APR, "35000.00"), fullMonth(JUN, "35000.00")));

		assertThat(result.months()).hasSize(1);
		assertThat(result.total()).isEqualByComparingTo("1000.00");
		assertThat(result.label()).isEqualTo("Arrears (Apr 2026)");
	}

	@Test
	void noPayslipsMeansNoMonths() {
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY, List.of());

		assertThat(result.months()).isEmpty();
		assertThat(result.total()).isEqualByComparingTo("0");
		assertThat(result.payable()).isFalse();
	}

	@Test
	void aLongNoteIsCollapsedToFitTheColumnAndStillParsesAsARange() {
		List<ArrearsCalculator.PaidMonth> paid = new java.util.ArrayList<>();
		YearMonth first = YearMonth.of(2024, 4);
		for (int i = 0; i < 30; i++) {
			paid.add(fullMonth(first.plusMonths(i), "35000.00"));
		}
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), first, first.plusMonths(29), paid);
		assertThat(result.note().length()).isGreaterThan(500);

		String note = ArrearsCalculator.fitNote(result);

		assertThat(note.length()).isLessThanOrEqualTo(500);
		assertThat(note).isEqualTo("Apr 2024 \u2013 Sep 2026 (30 months)");
		var parsed = ArrearsCalculator.parseNote(note);
		assertThat(parsed.collapsedFrom()).isEqualTo(first);
		assertThat(parsed.collapsedTo()).isEqualTo(YearMonth.of(2026, 9));
	}

	@Test
	void anItemisedNoteIsKeptAndParsesPerMonth() {
		var result = ArrearsCalculator.calculate(new BigDecimal("31000"), housing("5000"), APR, MAY,
				List.of(fullMonth(APR, "35000.00"), fullMonth(MAY, "35000.00")));

		String note = ArrearsCalculator.fitNote(result);

		assertThat(note).isEqualTo("Apr 2026: 1,000.00; May 2026: 1,000.00");
		var parsed = ArrearsCalculator.parseNote(note);
		assertThat(parsed.collapsedFrom()).isNull();
		assertThat(parsed.amounts().get(APR)).isEqualByComparingTo("1000");
		assertThat(parsed.amounts().get(MAY)).isEqualByComparingTo("1000");
	}

	@Test
	void arrearsAlreadyPaidForAMonthCountAsPaid() {
		var paid = fullMonth(APR, "35000.00").withArrearsPaid(new BigDecimal("1000"));

		var result = ArrearsCalculator.calculate(new BigDecimal("32000"), housing("5000"), APR, APR, List.of(paid));

		assertThat(result.total()).isEqualByComparingTo("1000.00");
	}
}
