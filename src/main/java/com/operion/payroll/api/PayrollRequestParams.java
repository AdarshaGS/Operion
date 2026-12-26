package com.operion.payroll.api;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;

import com.operion.common.InvalidRequestException;

/** Validation of loose query/body parameters shared by the statutory and TDS controllers; bad input is a 400, never a 500. */
final class PayrollRequestParams {

	static final int MIN_YEAR = 2000;
	static final int MAX_YEAR = 2100;

	private PayrollRequestParams() {
	}

	/** An ISO date (yyyy-MM-dd) between the years 2000 and 2100, or null when absent. */
	static LocalDate asOf(String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		LocalDate date;
		try {
			date = LocalDate.parse(value.trim());
		}
		catch (DateTimeParseException e) {
			throw new InvalidRequestException("asOf must be a date in the form yyyy-mm-dd");
		}
		if (date.getYear() < MIN_YEAR || date.getYear() > MAX_YEAR) {
			throw new InvalidRequestException("asOf must be between the years " + MIN_YEAR + " and " + MAX_YEAR);
		}
		return date;
	}

	/** The calendar year a financial year starts in: 2000..2100. */
	static int financialYear(Integer year) {
		if (year == null || year < MIN_YEAR || year > MAX_YEAR) {
			throw new InvalidRequestException("Financial year must be between " + MIN_YEAR + " and " + MAX_YEAR);
		}
		return year;
	}
}
