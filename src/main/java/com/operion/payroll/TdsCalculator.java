package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Monthly income-tax deduction at source (TDS) on salary, India, for one staff member and one run month, with no persistence.
 *
 * <p>EVERY NUMBER FED INTO THIS CALCULATOR (slabs, standard deduction, 87A rebate, cess, no-PAN rate) IS AN UNVERIFIED DEFAULT
 * until the organisation's CA confirms it; the rules below are conventions chosen for convenience, not tax advice.
 * <ul>
 * <li>Projected income for the financial year (April to March) = taxable earnings already paid in earlier months of the year
 * (finalized payslips only) + this month's earned gross including arrears + the structure's full monthly gross for every
 * remaining month of the year after this one. For someone with a known leaving date, remaining months stop at the leaving
 * month; for a leaver in this very month there are none.</li>
 * <li>Deductions: the standard deduction of the regime. The OLD regime also subtracts the amount the staff member declared for
 * the year. Employee PF and other chapter VI-A items are NOT worked out automatically: include them in the declared amount.
 * There is no investment-proof workflow.</li>
 * <li>Tax = slab tax on the taxable income, less the 87A rebate when the taxable income is within the regime's limit (the rebate
 * is capped at its maximum and at the slab tax; marginal relief is not applied), plus cess on the remainder. Rounded to 2 places.</li>
 * <li>Without a PAN the annual tax is the higher of that tax and projected income x the no-PAN rate, and a warning is returned.</li>
 * <li>Monthly TDS = (annual tax - TDS already deducted in the year) / months left including this one, rounded to the rupee
 * HALF_UP and never below zero, so a year that is already over-deducted yields 0 (refunds are not handled). Because the
 * figures are re-projected every month, a raise or a one-off arrears payment spreads itself over the remaining months.</li>
 * </ul>
 * Manual earning adjustments are part of this month's base, like every other earning line, and of later months' year-to-date.
 * The payslip's TDS line is recomputed whenever draft lines change.
 */
public final class TdsCalculator {

	public enum Regime {
		NEW, OLD;

		/** The stored value of a staff member's regime; anything unrecognised is the NEW regime (the default). */
		public static Regime of(String value) {
			return "OLD".equalsIgnoreCase(value) ? OLD : NEW;
		}
	}

	/** One income-tax band: income above minIncome up to maxIncome (null = no limit) is taxed at rate percent. */
	public record Slab(BigDecimal minIncome, BigDecimal maxIncome, BigDecimal rate) {
	}

	/** Settings in force for one month. */
	public record Settings(boolean enabled, BigDecimal newRegimeStandardDeduction, BigDecimal oldRegimeStandardDeduction,
			BigDecimal rebate87aNewLimit, BigDecimal rebate87aNewMax, BigDecimal rebate87aOldLimit, BigDecimal rebate87aOldMax,
			BigDecimal cessRate, BigDecimal noPanRate) {

		/** What an organisation with no saved settings gets: TDS off and no numbers (the service supplies the editable defaults). */
		public static Settings disabled() {
			BigDecimal zero = new BigDecimal("0.00");
			return new Settings(false, zero, zero, zero, zero, zero, zero, zero, new BigDecimal("20.00"));
		}
	}

	/**
	 * @param ytdTaxable taxable earnings on finalized payslips of the financial year before this month
	 * @param ytdTds TDS deducted on those payslips
	 * @param currentGross this month's earned gross including arrears
	 * @param monthlyStructureGross the structure's full monthly gross (basic plus earning lines, before proration)
	 * @param monthsAfterCurrent months of the financial year after this one in which the staff member is still expected to be paid
	 * @param oldRegimeDeclared the staff member's declared annual deductions for the old regime (null = none)
	 */
	public record Input(Regime regime, boolean hasPan, BigDecimal oldRegimeDeclared, BigDecimal ytdTaxable, BigDecimal ytdTds,
			BigDecimal currentGross, BigDecimal monthlyStructureGross, int monthsAfterCurrent) {
	}

	/** One slab's share of the tax, for the breakdown. */
	public record Band(BigDecimal minIncome, BigDecimal maxIncome, BigDecimal rate, BigDecimal incomeInBand, BigDecimal tax) {
	}

	/** The full working, shown to the staff member and to payroll as "How was this calculated?". */
	public record Result(Regime regime, BigDecimal ytdTaxable, BigDecimal currentGross, BigDecimal futureGross, int monthsAfterCurrent,
			BigDecimal projectedIncome, BigDecimal standardDeduction, BigDecimal declaredDeductions, BigDecimal taxableIncome,
			List<Band> bands, BigDecimal slabTax, BigDecimal rebate, BigDecimal cess, BigDecimal taxAfterCess, boolean noPanRuleApplied,
			BigDecimal annualTax, BigDecimal ytdTds, int monthsRemainingIncludingCurrent, BigDecimal monthlyTds, String warning) {
	}

	private TdsCalculator() {
	}

	public static Result calculate(Settings settings, List<Slab> slabsOfRegime, Input in) {
		boolean old = in.regime() == Regime.OLD;
		BigDecimal futureGross = in.monthlyStructureGross().multiply(BigDecimal.valueOf(in.monthsAfterCurrent()));
		BigDecimal projected = money(in.ytdTaxable().add(in.currentGross()).add(futureGross));
		BigDecimal standard = old ? settings.oldRegimeStandardDeduction() : settings.newRegimeStandardDeduction();
		BigDecimal declared = old && in.oldRegimeDeclared() != null ? in.oldRegimeDeclared() : BigDecimal.ZERO;
		BigDecimal taxable = projected.subtract(standard).subtract(declared).max(BigDecimal.ZERO);

		List<Band> bands = new ArrayList<>();
		BigDecimal slabTax = BigDecimal.ZERO;
		for (Slab slab : slabsOfRegime.stream().sorted(Comparator.comparing(Slab::minIncome)).toList()) {
			BigDecimal upper = slab.maxIncome() == null ? taxable : taxable.min(slab.maxIncome());
			BigDecimal inBand = upper.subtract(slab.minIncome()).max(BigDecimal.ZERO);
			BigDecimal tax = inBand.multiply(slab.rate()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
			bands.add(new Band(slab.minIncome(), slab.maxIncome(), slab.rate(), money(inBand), tax));
			slabTax = slabTax.add(tax);
		}
		BigDecimal rebateLimit = old ? settings.rebate87aOldLimit() : settings.rebate87aNewLimit();
		BigDecimal rebateMax = old ? settings.rebate87aOldMax() : settings.rebate87aNewMax();
		BigDecimal rebate = taxable.compareTo(rebateLimit) <= 0 ? slabTax.min(rebateMax) : BigDecimal.ZERO;
		BigDecimal afterRebate = slabTax.subtract(rebate);
		BigDecimal cess = afterRebate.multiply(settings.cessRate()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
		BigDecimal taxAfterCess = money(afterRebate.add(cess));

		BigDecimal annual = taxAfterCess;
		boolean noPan = false;
		String warning = null;
		if (!in.hasPan()) {
			BigDecimal flat = projected.multiply(settings.noPanRate()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
			noPan = flat.compareTo(taxAfterCess) > 0;
			annual = flat.max(taxAfterCess);
			warning = "No PAN on record: tax is deducted at the higher of the normal tax and " + settings.noPanRate().stripTrailingZeros().toPlainString()
					+ "% of income. Add the PAN in the staff statutory details.";
		}
		int months = 1 + in.monthsAfterCurrent();
		BigDecimal monthly = annual.subtract(in.ytdTds()).divide(BigDecimal.valueOf(months), 0, RoundingMode.HALF_UP).max(BigDecimal.ZERO)
				.setScale(2, RoundingMode.UNNECESSARY);
		return new Result(in.regime(), money(in.ytdTaxable()), money(in.currentGross()), money(futureGross), in.monthsAfterCurrent(), projected,
				money(standard), money(declared), money(taxable), List.copyOf(bands), money(slabTax), money(rebate), money(cess), taxAfterCess,
				noPan, annual, money(in.ytdTds()), months, monthly, warning);
	}

	/** First day of the financial year (1 April) that contains the month. */
	public static LocalDate financialYearStart(YearMonth month) {
		return LocalDate.of(month.getMonthValue() >= 4 ? month.getYear() : month.getYear() - 1, 4, 1);
	}

	/**
	 * Months of the financial year after {@code month} in which the staff member is still expected to be paid: up to March, or up to
	 * the month of the leaving date when it is known and earlier (none when the leaving date is in or before {@code month}).
	 */
	public static int monthsAfter(YearMonth month, LocalDate leavingDate) {
		YearMonth last = YearMonth.from(financialYearStart(month).plusYears(1).minusDays(1));
		if (leavingDate != null && YearMonth.from(leavingDate).isBefore(last)) {
			last = YearMonth.from(leavingDate);
		}
		return (int) Math.max(0, ChronoUnit.MONTHS.between(month, last));
	}

	private static BigDecimal money(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}
}
