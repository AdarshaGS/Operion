package com.operion.payroll;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.List;

/**
 * India statutory deductions (PF, ESI, Professional Tax) for one payslip, with no persistence.
 *
 * <p>EVERY RATE AND RULE HERE IS AN UNVERIFIED DEFAULT: the organisation's CA must confirm them before they are enabled.
 * The rounding rules below are conventions chosen for convenience, not legal advice.
 * <ul>
 * <li>PF: wage = earned basic (prorated, after loss of pay) plus arrears; capped at the wage ceiling when
 * {@code pfCapAtCeiling}. Employee and employer PF = wage x rate, rounded to the rupee HALF_UP. Only the basic share of the
 * arrears counts ({@code Input.arrearsBasic}, recorded on the ARREARS line); for older lines that have no basic share the
 * whole arrears amount is counted, which can overstate the wage when the revision also raised allowances.</li>
 * <li>ESI: eligibility is decided on the full monthly gross of the salary structure (before proration) being at or below the
 * threshold. Wage = earned gross including arrears. Employee and employer ESI = wage x rate, rounded UP to the next rupee.</li>
 * <li>Professional Tax: the first slab (by minimum) whose inclusive upper limit covers the earned gross including arrears; an
 * amount between two slabs therefore falls into the higher one. A slab's month override replaces its amount in that month.</li>
 * </ul>
 * Not-applicable items come back as null (never a zero line).
 */
public final class StatutoryCalculator {

	/** Settings in force for one month. */
	public record Settings(boolean pfEnabled, boolean esiEnabled, boolean ptEnabled, BigDecimal pfEmployeeRate,
			BigDecimal pfEmployerRate, BigDecimal pfWageCeiling, boolean pfCapAtCeiling, BigDecimal esiEmployeeRate,
			BigDecimal esiEmployerRate, BigDecimal esiWageThreshold, String ptState) {

		/** What an organisation with no saved settings gets: everything off, the default rates ready to edit. */
		public static Settings disabled() {
			return new Settings(false, false, false, new BigDecimal("12.00"), new BigDecimal("12.00"), new BigDecimal("15000.00"),
					true, new BigDecimal("0.75"), new BigDecimal("3.25"), new BigDecimal("21000.00"), null);
		}

		public boolean anyEnabled() {
			return pfEnabled || esiEnabled || ptEnabled;
		}
	}

	/** One Professional Tax slab; maxGross null means no upper limit. */
	public record Slab(BigDecimal minGross, BigDecimal maxGross, BigDecimal monthlyAmount, Integer monthOverride,
			BigDecimal monthOverrideAmount) {
	}

	/**
	 * @param earnedBasic the payslip's BASIC line after proration and loss of pay
	 * @param arrears sum of the ARREARS lines
	 * @param arrearsBasic the basic share of those arrears (sum of the lines' basic shares); null when any line has none, in which
	 *        case the whole arrears amount is used for the PF wage
	 * @param earnedGross gross earnings including arrears, before statutory, loan and adjustment lines
	 * @param fullMonthlyGross the structure's basic plus earning lines at full monthly value (before proration)
	 * @param calendarMonth 1-12
	 */
	public record Input(BigDecimal earnedBasic, BigDecimal arrears, BigDecimal arrearsBasic, BigDecimal earnedGross,
			BigDecimal fullMonthlyGross, int calendarMonth) {

		/** Arrears with no recorded basic share: the whole amount counts towards the PF wage. */
		public Input(BigDecimal earnedBasic, BigDecimal arrears, BigDecimal earnedGross, BigDecimal fullMonthlyGross, int calendarMonth) {
			this(earnedBasic, arrears, null, earnedGross, fullMonthlyGross, calendarMonth);
		}
	}

	public record Result(BigDecimal pfWage, BigDecimal employeePf, BigDecimal employerPf, BigDecimal esiWage,
			BigDecimal employeeEsi, BigDecimal employerEsi, BigDecimal professionalTax) {
	}

	private StatutoryCalculator() {
	}

	public static Result calculate(Settings settings, List<Slab> slabs, boolean pfOptOut, Input input) {
		BigDecimal pfWage = null;
		BigDecimal employeePf = null;
		BigDecimal employerPf = null;
		if (settings.pfEnabled() && !pfOptOut) {
			pfWage = input.earnedBasic().add(input.arrearsBasic() != null ? input.arrearsBasic() : input.arrears());
			if (settings.pfCapAtCeiling()) {
				pfWage = pfWage.min(settings.pfWageCeiling());
			}
			pfWage = money(pfWage);
			employeePf = rupees(pfWage, settings.pfEmployeeRate(), RoundingMode.HALF_UP);
			employerPf = rupees(pfWage, settings.pfEmployerRate(), RoundingMode.HALF_UP);
		}
		BigDecimal esiWage = null;
		BigDecimal employeeEsi = null;
		BigDecimal employerEsi = null;
		if (settings.esiEnabled() && input.fullMonthlyGross().compareTo(settings.esiWageThreshold()) <= 0) {
			esiWage = money(input.earnedGross());
			employeeEsi = rupees(esiWage, settings.esiEmployeeRate(), RoundingMode.CEILING);
			employerEsi = rupees(esiWage, settings.esiEmployerRate(), RoundingMode.CEILING);
		}
		BigDecimal professionalTax = null;
		if (settings.ptEnabled() && settings.ptState() != null) {
			professionalTax = professionalTax(slabs, input.earnedGross(), input.calendarMonth());
		}
		return new Result(pfWage, employeePf, employerPf, esiWage, employeeEsi, employerEsi, professionalTax);
	}

	private static BigDecimal professionalTax(List<Slab> slabs, BigDecimal gross, int calendarMonth) {
		// A gross below the first slab's minimum is under every slab: no Professional Tax. (A gross in a gap between two slabs
		// still falls into the higher one, as before.)
		if (slabs.stream().noneMatch(slab -> slab.minGross().compareTo(gross) <= 0)) {
			return null;
		}
		return slabs.stream().sorted(Comparator.comparing(Slab::minGross))
				.filter(slab -> slab.maxGross() == null || gross.compareTo(slab.maxGross()) <= 0)
				.findFirst()
				.map(slab -> slab.monthOverride() != null && slab.monthOverride() == calendarMonth && slab.monthOverrideAmount() != null
						? slab.monthOverrideAmount() : slab.monthlyAmount())
				.map(StatutoryCalculator::money)
				.orElse(null);
	}

	private static BigDecimal rupees(BigDecimal wage, BigDecimal ratePercent, RoundingMode mode) {
		return wage.multiply(ratePercent).divide(BigDecimal.valueOf(100), 0, mode).setScale(2, RoundingMode.UNNECESSARY);
	}

	private static BigDecimal money(BigDecimal value) {
		return value.setScale(2, RoundingMode.HALF_UP);
	}
}
