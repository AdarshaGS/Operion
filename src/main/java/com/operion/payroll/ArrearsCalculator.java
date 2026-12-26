package com.operion.payroll;

import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Salary revision arrears, with no persistence. For each past month in [from, to] that has a finalized payslip, the
 * difference between what the staff member would have earned under the revised structure and what that payslip paid.
 * "Earned" uses the same arithmetic as a payslip ({@link PayrollProration#monthlyAmount} then {@link PayrollProration#prorate})
 * with that payslip's own payable/calendar days, so a part month or unpaid days of that month still apply. Only earnings count: the
 * paid side is the payslip's BASIC and STRUCTURE earning lines (never adjustments, loans or earlier arrears) and the new side is
 * basic plus the EARNING structure lines. Months without a payslip are skipped; negative months are netted against positive ones.
 * A negative total is the caller's to report - recovery is out of scope, so no negative earning is ever created.
 */
public final class ArrearsCalculator {

	private static final Locale LOCALE = Locale.ENGLISH;

	/** One line of the revised structure. */
	public record StructureLine(ComponentType type, CalculationBasis basis, BigDecimal value) {
	}

	/**
	 * What a finalized payslip paid in one month. payableDays already excludes that month's unpaid days. paidBasic is the BASIC
	 * line alone (null when unknown, which makes the arrears' basic share unknown too).
	 */
	public record PaidMonth(YearMonth month, int calendarDays, BigDecimal payableDays, BigDecimal paidEarnings, BigDecimal paidBasic) {

		public PaidMonth(YearMonth month, int calendarDays, BigDecimal payableDays, BigDecimal paidEarnings) {
			this(month, calendarDays, payableDays, paidEarnings, null);
		}

		/**
		 * The same month with arrears already paid for it by an earlier revision counted as paid. The basic share of that
		 * arrears is not itemised per month, so the paid basic becomes unknown (null).
		 */
		public PaidMonth withArrearsPaid(BigDecimal arrearsPaid) {
			return new PaidMonth(month, calendarDays, payableDays, paidEarnings.add(arrearsPaid), null);
		}

		public static PaidMonth of(Payslip payslip, List<PayslipLine> lines) {
			YearMonth month = payslip.getPayrollRun().period();
			int calendarDays = payslip.getCalendarDays() == null ? month.lengthOfMonth() : payslip.getCalendarDays();
			BigDecimal payable = payslip.getPayableDays() == null ? BigDecimal.valueOf(calendarDays) : payslip.getPayableDays();
			BigDecimal paid = BigDecimal.ZERO;
			BigDecimal paidBasic = BigDecimal.ZERO;
			for (PayslipLine line : lines) {
				if (line.getType() == ComponentType.EARNING && line.getSource() == PayslipLineSource.BASIC) {
					paidBasic = paidBasic.add(line.getAmount());
				}
				boolean structureEarning = line.getType() == ComponentType.EARNING
						&& (line.getSource() == PayslipLineSource.BASIC || line.getSource() == PayslipLineSource.STRUCTURE);
				if (structureEarning) {
					paid = paid.add(line.getAmount());
				}
			}
			return new PaidMonth(month, calendarDays, payable, paid, paidBasic);
		}
	}

	public record MonthDifference(YearMonth month, BigDecimal difference) {
	}

	/**
	 * months is empty when no month in range had a payslip. total is the netted sum (may be negative or zero). basicTotal is the
	 * netted difference of the basic alone (null when a paid month's basic is unknown).
	 */
	public record Result(List<MonthDifference> months, BigDecimal total, BigDecimal basicTotal) {

		/** The part of a payable total that is basic, for the PF wage: clamped to 0..total; null when unknown. */
		public BigDecimal basicShare() {
			if (basicTotal == null) {
				return null;
			}
			return basicTotal.max(BigDecimal.ZERO).min(total.max(BigDecimal.ZERO));
		}

		public boolean payable() {
			return total.signum() > 0;
		}

		/** "Arrears (Apr–May 2026)", "Arrears (Apr 2026)" or "Arrears (Dec 2025–Feb 2026)"; covers the months that had a payslip. */
		public String label() {
			return "Arrears (" + periodText() + ")";
		}

		public String periodText() {
			YearMonth first = months.get(0).month();
			YearMonth last = months.get(months.size() - 1).month();
			if (first.equals(last)) {
				return monthName(first, true);
			}
			return first.getYear() == last.getYear() ? monthName(first, false) + "\u2013" + monthName(last, true)
					: monthName(first, true) + "\u2013" + monthName(last, true);
		}

		/** "Apr 2026: 1,200.00; May 2026: 1,200.00". */
		public String note() {
			List<String> parts = new ArrayList<>();
			for (MonthDifference month : months) {
				parts.add(monthName(month.month(), true) + ": " + money(month.difference()));
			}
			return String.join("; ", parts);
		}
	}

	static final int NOTE_MAX_LENGTH = 500;

	/**
	 * The per-month breakdown, or a collapsed range ("Apr 2024 \u2013 Mar 2026 (24 months)") when it would not fit the
	 * 500-character note column.
	 */
	public static String fitNote(Result result) {
		String note = result.note();
		if (note.length() <= NOTE_MAX_LENGTH) {
			return note;
		}
		YearMonth first = result.months().get(0).month();
		YearMonth last = result.months().get(result.months().size() - 1).month();
		return rangeText(first, last) + " (" + result.months().size() + " months)";
	}

	static String rangeText(YearMonth first, YearMonth last) {
		return monthName(first, true) + " \u2013 " + monthName(last, true);
	}

	/** amounts per month from a note; collapsedFrom/collapsedTo are set instead when the note was collapsed (no amounts). */
	public record ParsedNote(Map<YearMonth, BigDecimal> amounts, YearMonth collapsedFrom, YearMonth collapsedTo) {
	}

	private static final DateTimeFormatter MONTH_FORMAT = DateTimeFormatter.ofPattern("MMM yyyy", LOCALE);
	private static final Pattern COLLAPSED = Pattern.compile("^(\\w{3} \\d{4}) \u2013 (\\w{3} \\d{4}) \\(\\d+ months\\)$");

	/** Reads a note written by {@link #fitNote}; unparseable parts are ignored (older notes were always itemised). */
	public static ParsedNote parseNote(String note) {
		Matcher collapsed = COLLAPSED.matcher(note.trim());
		if (collapsed.matches()) {
			return new ParsedNote(Map.of(), YearMonth.parse(collapsed.group(1), MONTH_FORMAT), YearMonth.parse(collapsed.group(2), MONTH_FORMAT));
		}
		Map<YearMonth, BigDecimal> amounts = new HashMap<>();
		for (String part : note.split(";")) {
			int colon = part.lastIndexOf(':');
			if (colon < 0) {
				continue;
			}
			try {
				YearMonth month = YearMonth.parse(part.substring(0, colon).trim(), MONTH_FORMAT);
				BigDecimal amount = new BigDecimal(part.substring(colon + 1).trim().replace(",", ""));
				amounts.merge(month, amount, BigDecimal::add);
			}
			catch (java.time.format.DateTimeParseException | NumberFormatException ignored) {
				// not a month entry
			}
		}
		return new ParsedNote(amounts, null, null);
	}

	private ArrearsCalculator() {
	}

	/**
	 * @param basic the revised structure's monthly basic (full month)
	 * @param lines the revised structure's lines
	 * @param paid the finalized payslips found for the staff member; months outside [from, to] are ignored
	 */
	public static Result calculate(BigDecimal basic, List<StructureLine> lines, YearMonth from, YearMonth to,
			List<PaidMonth> paid) {
		List<MonthDifference> months = new ArrayList<>();
		BigDecimal total = BigDecimal.ZERO;
		BigDecimal basicTotal = BigDecimal.ZERO;
		for (YearMonth month = from; !month.isAfter(to); month = month.plusMonths(1)) {
			PaidMonth slip = find(paid, month);
			if (slip == null) {
				continue;
			}
			PayrollProration.Days days = new PayrollProration.Days(slip.calendarDays(), slip.payableDays());
			BigDecimal earnedBasic = PayrollProration.prorate(basic, days);
			BigDecimal earned = earnedBasic;
			for (StructureLine line : lines) {
				if (line.type() == ComponentType.EARNING) {
					earned = earned.add(PayrollProration.prorate(PayrollProration.monthlyAmount(line.basis(), basic, line.value()), days));
				}
			}
			BigDecimal difference = earned.subtract(slip.paidEarnings());
			months.add(new MonthDifference(month, difference));
			total = total.add(difference);
			basicTotal = basicTotal == null || slip.paidBasic() == null ? null : basicTotal.add(earnedBasic.subtract(slip.paidBasic()));
		}
		return new Result(List.copyOf(months), total, basicTotal);
	}

	private static PaidMonth find(List<PaidMonth> paid, YearMonth month) {
		return paid.stream().filter(slip -> slip.month().equals(month)).findFirst().orElse(null);
	}

	private static String monthName(YearMonth month, boolean withYear) {
		String name = month.getMonth().getDisplayName(TextStyle.SHORT, LOCALE);
		return withYear ? name + " " + month.getYear() : name;
	}

	static String money(BigDecimal amount) {
		return new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(LOCALE)).format(amount);
	}
}
