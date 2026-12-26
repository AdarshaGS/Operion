package com.operion.payroll;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;

import com.operion.payroll.StatutoryCalculator.Input;
import com.operion.payroll.StatutoryCalculator.Result;
import com.operion.payroll.StatutoryCalculator.Settings;
import com.operion.payroll.StatutoryCalculator.Slab;
import org.junit.jupiter.api.Test;

/** The default rates used here are unverified defaults, exactly as in the product. */
class StatutoryCalculatorTest {

	private static final Settings OFF = Settings.disabled();
	private static final List<Slab> KARNATAKA_LIKE = List.of(
			new Slab(bd("0"), bd("24999"), bd("0"), null, null),
			new Slab(bd("25000"), null, bd("200"), 2, bd("300")));

	private static BigDecimal bd(String value) {
		return new BigDecimal(value);
	}

	private static Settings pf(boolean cap) {
		Settings d = Settings.disabled();
		return new Settings(true, false, false, d.pfEmployeeRate(), d.pfEmployerRate(), d.pfWageCeiling(), cap, d.esiEmployeeRate(),
				d.esiEmployerRate(), d.esiWageThreshold(), null);
	}

	private static Settings esi() {
		Settings d = Settings.disabled();
		return new Settings(false, true, false, d.pfEmployeeRate(), d.pfEmployerRate(), d.pfWageCeiling(), true, d.esiEmployeeRate(),
				d.esiEmployerRate(), d.esiWageThreshold(), null);
	}

	private static Settings pt(String state) {
		Settings d = Settings.disabled();
		return new Settings(false, false, true, d.pfEmployeeRate(), d.pfEmployerRate(), d.pfWageCeiling(), true, d.esiEmployeeRate(),
				d.esiEmployerRate(), d.esiWageThreshold(), state);
	}

	private static Input input(String basic, String arrears, String earnedGross, String fullGross, int month) {
		return new Input(bd(basic), bd(arrears), bd(earnedGross), bd(fullGross), month);
	}

	@Test
	void everythingDisabledProducesNothing() {
		Result r = StatutoryCalculator.calculate(OFF, KARNATAKA_LIKE, false, input("30000", "0", "35000", "35000", 3));
		assertThat(r.employeePf()).isNull();
		assertThat(r.employerPf()).isNull();
		assertThat(r.employeeEsi()).isNull();
		assertThat(r.professionalTax()).isNull();
		assertThat(r.pfWage()).isNull();
		assertThat(OFF.anyEnabled()).isFalse();
	}

	@Test
	void pfIsCappedAtTheWageCeilingByDefault() {
		Result r = StatutoryCalculator.calculate(pf(true), List.of(), false, input("30000", "0", "35000", "35000", 3));
		assertThat(r.pfWage()).isEqualByComparingTo("15000.00");
		assertThat(r.employeePf()).isEqualByComparingTo("1800.00");
		assertThat(r.employerPf()).isEqualByComparingTo("1800.00");
	}

	@Test
	void pfUncappedUsesTheWholeEarnedBasicAndRoundsToTheRupee() {
		Result r = StatutoryCalculator.calculate(pf(false), List.of(), false, input("30000.50", "0", "35000", "35000", 3));
		assertThat(r.pfWage()).isEqualByComparingTo("30000.50");
		// 30000.50 x 12% = 3600.06 -> 3600
		assertThat(r.employeePf()).isEqualByComparingTo("3600.00");
		// 12000.50 x 12% = 1440.06 -> 1440; 12004.00 x 12% = 1440.48 -> 1440; 12005 x 12% = 1440.6 -> 1441
		assertThat(StatutoryCalculator.calculate(pf(false), List.of(), false, input("12005", "0", "12005", "12005", 3)).employeePf())
				.isEqualByComparingTo("1441.00");
	}

	@Test
	void pfUsesTheProratedBasicAndIncludesArrears() {
		// Half-month basic of 6000 plus 1000 of arrears: 7000 x 12% = 840.
		Result r = StatutoryCalculator.calculate(pf(true), List.of(), false, input("6000", "1000", "9000", "20000", 3));
		assertThat(r.pfWage()).isEqualByComparingTo("7000.00");
		assertThat(r.employeePf()).isEqualByComparingTo("840.00");
	}

	@Test
	void pfCountsOnlyTheBasicShareOfTheArrearsWhenItIsKnown() {
		// 6000 basic + 400 basic share of 1000 arrears = 6400 x 12% = 768; the allowance part of the arrears is not a PF wage.
		Result r = StatutoryCalculator.calculate(pf(true), List.of(), false,
				new Input(bd("6000"), bd("1000"), bd("400"), bd("9000"), bd("20000"), 3));
		assertThat(r.pfWage()).isEqualByComparingTo("6400.00");
		assertThat(r.employeePf()).isEqualByComparingTo("768.00");
	}

	@Test
	void pfFallsBackToTheWholeArrearsWhenNoBasicShareWasRecorded() {
		Result r = StatutoryCalculator.calculate(pf(true), List.of(), false,
				new Input(bd("6000"), bd("1000"), null, bd("9000"), bd("20000"), 3));
		assertThat(r.pfWage()).isEqualByComparingTo("7000.00");
	}

	@Test
	void anOptedOutStaffMemberHasNoPfAtAll() {
		Result r = StatutoryCalculator.calculate(pf(true), List.of(), true, input("30000", "0", "35000", "35000", 3));
		assertThat(r.employeePf()).isNull();
		assertThat(r.employerPf()).isNull();
		assertThat(r.pfWage()).isNull();
	}

	@Test
	void esiAppliesOnlyWhenTheFullMonthlyGrossIsWithinTheThreshold() {
		Result eligible = StatutoryCalculator.calculate(esi(), List.of(), false, input("15000", "0", "20000", "21000", 3));
		assertThat(eligible.esiWage()).isEqualByComparingTo("20000.00");
		// 20000 x 0.75% = 150.00 ; x 3.25% = 650.00
		assertThat(eligible.employeeEsi()).isEqualByComparingTo("150.00");
		assertThat(eligible.employerEsi()).isEqualByComparingTo("650.00");

		Result over = StatutoryCalculator.calculate(esi(), List.of(), false, input("15000", "0", "20000", "21000.01", 3));
		assertThat(over.employeeEsi()).isNull();
		assertThat(over.employerEsi()).isNull();
		assertThat(over.esiWage()).isNull();
	}

	@Test
	void eligibilityUsesTheFullGrossEvenWhenTheEarnedGrossIsLowerAfterProration() {
		// Full gross 30000 is over the threshold, although a half month earns only 15000: not eligible.
		Result r = StatutoryCalculator.calculate(esi(), List.of(), false, input("10000", "0", "15000", "30000", 3));
		assertThat(r.employeeEsi()).isNull();
	}

	@Test
	void esiRoundsUpToTheNextRupeeAndIncludesArrearsInTheWage() {
		// Earned 10001 incl. arrears: 10001 x 0.75% = 75.0075 -> 76; x 3.25% = 325.0325 -> 326.
		Result r = StatutoryCalculator.calculate(esi(), List.of(), false, input("8000", "1001", "10001", "9000", 3));
		assertThat(r.employeeEsi()).isEqualByComparingTo("76.00");
		assertThat(r.employerEsi()).isEqualByComparingTo("326.00");
	}

	@Test
	void professionalTaxUsesTheSlabOfTheEarnedGross() {
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), KARNATAKA_LIKE, false, input("1", "0", "24999", "1", 3)).professionalTax())
				.isEqualByComparingTo("0.00");
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), KARNATAKA_LIKE, false, input("1", "0", "25000", "1", 3)).professionalTax())
				.isEqualByComparingTo("200.00");
		// An amount between two slabs falls into the higher one.
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), KARNATAKA_LIKE, false, input("1", "0", "24999.50", "1", 3)).professionalTax())
				.isEqualByComparingTo("200.00");
	}

	@Test
	void aGrossBelowEverySlabPaysNoProfessionalTax() {
		List<Slab> startsAt10000 = List.of(new Slab(bd("10000"), bd("24999"), bd("150"), null, null),
				new Slab(bd("25000"), null, bd("200"), null, null));
		assertThat(StatutoryCalculator.calculate(pt("X"), startsAt10000, false, input("1", "0", "9999", "1", 3)).professionalTax()).isNull();
		assertThat(StatutoryCalculator.calculate(pt("X"), startsAt10000, false, input("1", "0", "10000", "1", 3)).professionalTax())
				.isEqualByComparingTo("150.00");
	}

	@Test
	void theFebruaryOverrideReplacesTheMonthlyAmount() {
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), KARNATAKA_LIKE, false, input("1", "0", "40000", "1", 2)).professionalTax())
				.isEqualByComparingTo("300.00");
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), KARNATAKA_LIKE, false, input("1", "0", "40000", "1", 3)).professionalTax())
				.isEqualByComparingTo("200.00");
	}

	@Test
	void ptWithoutAStateOrSlabsIsNotApplied() {
		assertThat(StatutoryCalculator.calculate(pt(null), KARNATAKA_LIKE, false, input("1", "0", "40000", "1", 3)).professionalTax()).isNull();
		assertThat(StatutoryCalculator.calculate(pt("Karnataka"), List.of(), false, input("1", "0", "40000", "1", 3)).professionalTax()).isNull();
	}
}
