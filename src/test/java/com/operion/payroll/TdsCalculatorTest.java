package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

import com.operion.payroll.TdsCalculator.Input;
import com.operion.payroll.TdsCalculator.Regime;
import com.operion.payroll.TdsCalculator.Result;
import com.operion.payroll.TdsCalculator.Settings;
import com.operion.payroll.TdsCalculator.Slab;
import org.junit.jupiter.api.Test;

/** Every number here is an unverified default (slabs, standard deduction, rebate, cess), used only to exercise the arithmetic. */
class TdsCalculatorTest {

	private static final Settings SETTINGS = new Settings(true, bd("75000"), bd("50000"), bd("1200000"), bd("60000"), bd("500000"),
			bd("12500"), bd("4"), bd("20"));
	private static final List<Slab> NEW = List.of(slab("0", "400000", "0"), slab("400000", "800000", "5"), slab("800000", "1200000", "10"),
			slab("1200000", "1600000", "15"), slab("1600000", "2000000", "20"), slab("2000000", "2400000", "25"), slab("2400000", null, "30"));
	private static final List<Slab> OLD = List.of(slab("0", "250000", "0"), slab("250000", "500000", "5"), slab("500000", "1000000", "20"),
			slab("1000000", null, "30"));

	private static BigDecimal bd(String value) {
		return new BigDecimal(value);
	}

	private static Slab slab(String min, String max, String rate) {
		return new Slab(bd(min), max == null ? null : bd(max), bd(rate));
	}

	private static Input input(Regime regime, boolean pan, String declared, String ytdTaxable, String ytdTds, String current, String monthly,
			int after) {
		return new Input(regime, pan, declared == null ? null : bd(declared), bd(ytdTaxable), bd(ytdTds), bd(current), bd(monthly), after);
	}

	@Test
	void newRegimeUnderTheRebateLimitPaysNothing() {
		// 50,000 x 12 = 600,000; less 75,000 = 525,000; slab tax 6,250 is fully rebated.
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "0", "0", "50000", "50000", 11));
		assertThat(r.projectedIncome()).isEqualByComparingTo("600000");
		assertThat(r.taxableIncome()).isEqualByComparingTo("525000");
		assertThat(r.slabTax()).isEqualByComparingTo("6250");
		assertThat(r.rebate()).isEqualByComparingTo("6250");
		assertThat(r.annualTax()).isEqualByComparingTo("0");
		assertThat(r.monthlyTds()).isEqualByComparingTo("0");
	}

	@Test
	void newRegimeAboveTheRebateLimitSpreadsTheAnnualTaxOverTheYear() {
		// 150,000 x 12 = 1,800,000; taxable 1,725,000; slabs 20,000 + 40,000 + 60,000 + 25,000 = 145,000; cess 5,800 = 150,800; / 12.
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "0", "0", "150000", "150000", 11));
		assertThat(r.slabTax()).isEqualByComparingTo("145000");
		assertThat(r.cess()).isEqualByComparingTo("5800");
		assertThat(r.annualTax()).isEqualByComparingTo("150800");
		assertThat(r.monthsRemainingIncludingCurrent()).isEqualTo(12);
		assertThat(r.monthlyTds()).isEqualByComparingTo("12567");
		assertThat(r.bands()).hasSize(7);
	}

	@Test
	void oldRegimeSubtractsTheStandardDeductionAndTheDeclaredAmount() {
		// 100,000 x 12 = 1,200,000 - 50,000 - 150,000 declared = 1,000,000; slabs 12,500 + 100,000 = 112,500; cess 4,500 = 117,000; / 12.
		Result r = TdsCalculator.calculate(SETTINGS, OLD, input(Regime.OLD, true, "150000", "0", "0", "100000", "100000", 11));
		assertThat(r.standardDeduction()).isEqualByComparingTo("50000");
		assertThat(r.declaredDeductions()).isEqualByComparingTo("150000");
		assertThat(r.taxableIncome()).isEqualByComparingTo("1000000");
		assertThat(r.annualTax()).isEqualByComparingTo("117000");
		assertThat(r.monthlyTds()).isEqualByComparingTo("9750");
	}

	@Test
	void theNewRegimeIgnoresTheOldRegimeDeclaration() {
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, "150000", "0", "0", "150000", "150000", 11));
		assertThat(r.declaredDeductions()).isEqualByComparingTo("0");
		assertThat(r.annualTax()).isEqualByComparingTo("150800");
	}

	@Test
	void aMidYearJoinerIsProjectedOverTheirRemainingMonthsOnly() {
		// Joined October: ytd is 0, this month plus November to March (5 months) at 300,000 = 1,800,000 -> 150,800; 6 months left.
		YearMonth october = YearMonth.of(2026, 10);
		assertThat(TdsCalculator.monthsAfter(october, null)).isEqualTo(5);
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "0", "0", "300000", "300000", 5));
		assertThat(r.projectedIncome()).isEqualByComparingTo("1800000");
		assertThat(r.monthsRemainingIncludingCurrent()).isEqualTo(6);
		assertThat(r.monthlyTds()).isEqualByComparingTo("25133");
	}

	@Test
	void aLeaverInTheMonthHasNoFutureMonthsAndPaysTheOutstandingTaxInOneGo() {
		YearMonth october = YearMonth.of(2026, 10);
		assertThat(TdsCalculator.monthsAfter(october, LocalDate.of(2026, 10, 20))).isZero();
		assertThat(TdsCalculator.monthsAfter(october, LocalDate.of(2026, 12, 31))).isEqualTo(2);
		assertThat(TdsCalculator.monthsAfter(october, LocalDate.of(2027, 8, 1))).isEqualTo(5);
		// Six months at 300,000 paid (1,800,000) with 75,000 of TDS taken; this month 300,000 more, nothing after.
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "1500000", "75000", "300000", "300000", 0));
		assertThat(r.monthsRemainingIncludingCurrent()).isEqualTo(1);
		assertThat(r.projectedIncome()).isEqualByComparingTo("1800000");
		assertThat(r.monthlyTds()).isEqualByComparingTo("75800");
	}

	@Test
	void anOverDeductedYearGivesZeroNeverNegative() {
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "0", "200000", "150000", "150000", 11));
		assertThat(r.annualTax()).isEqualByComparingTo("150800");
		assertThat(r.monthlyTds()).isEqualByComparingTo("0");
	}

	@Test
	void withoutAPanTheHigherOfTheNormalTaxAndTheFlatRateApplies() {
		// 600,000 would be rebated to 0, but 20% of 600,000 = 120,000 a year = 10,000 a month.
		Result r = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, false, null, "0", "0", "50000", "50000", 11));
		assertThat(r.noPanRuleApplied()).isTrue();
		assertThat(r.annualTax()).isEqualByComparingTo("120000");
		assertThat(r.monthlyTds()).isEqualByComparingTo("10000");
		assertThat(r.warning()).contains("No PAN");
		Result withPan = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "0", "0", "50000", "50000", 11));
		assertThat(withPan.warning()).isNull();
	}

	@Test
	void arrearsInTheCurrentMonthRaiseTheProjectionAndTheTax() {
		// March, 1,600,000 already paid: 150,000 salary + 50,000 arrears makes 1,800,000 (150,800); salary alone 1,750,000 (140,400).
		Result withArrears = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "1600000", "0", "200000", "150000", 0));
		Result without = TdsCalculator.calculate(SETTINGS, NEW, input(Regime.NEW, true, null, "1600000", "0", "150000", "150000", 0));
		assertThat(withArrears.annualTax()).isEqualByComparingTo("150800");
		assertThat(without.annualTax()).isEqualByComparingTo("140400");
		assertThat(withArrears.monthlyTds()).isEqualByComparingTo("150800");
	}

	@Test
	void financialYearStartsInApril() {
		assertThat(TdsCalculator.financialYearStart(YearMonth.of(2026, 4))).isEqualTo(LocalDate.of(2026, 4, 1));
		assertThat(TdsCalculator.financialYearStart(YearMonth.of(2027, 3))).isEqualTo(LocalDate.of(2026, 4, 1));
		assertThat(TdsCalculator.monthsAfter(YearMonth.of(2027, 3), null)).isZero();
		assertThat(TdsCalculator.monthsAfter(YearMonth.of(2026, 4), null)).isEqualTo(11);
	}
}
