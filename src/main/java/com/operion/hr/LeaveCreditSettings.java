package com.operion.hr;

import java.time.LocalDate;

import com.operion.common.InvalidRequestException;

/**
 * A leave type's crediting rule. YEARLY carries no other values.
 *
 * @param creditFrom first month to credit, as its first day
 * @param maxBalance unused days at which crediting pauses; null for no limit
 */
public record LeaveCreditSettings(LeaveCreditMethod method, Double monthlyDays, LocalDate creditFrom, Double maxBalance) {

	public static final LeaveCreditSettings YEARLY = new LeaveCreditSettings(LeaveCreditMethod.YEARLY, null, null, null);

	private static final double MAX_MONTHLY_DAYS = 31;

	public LeaveCreditSettings {
		if (method != LeaveCreditMethod.MONTHLY) {
			method = LeaveCreditMethod.YEARLY;
			monthlyDays = null;
			creditFrom = null;
			maxBalance = null;
		} else {
			if (monthlyDays == null || !(monthlyDays > 0) || monthlyDays > MAX_MONTHLY_DAYS) {
				throw new InvalidRequestException("Days per month must be more than 0 and at most " + (int) MAX_MONTHLY_DAYS);
			}
			requireQuarterDays(monthlyDays, "Days per month");
			if (creditFrom == null) {
				throw new InvalidRequestException("Choose the month to start crediting from");
			}
			creditFrom = creditFrom.withDayOfMonth(1);
			if (maxBalance != null) {
				if (!(maxBalance > 0) || maxBalance > HrService.MAX_ALLOCATED_DAYS) {
					throw new InvalidRequestException("Maximum balance must be more than 0 and at most " + (int) HrService.MAX_ALLOCATED_DAYS);
				}
				requireQuarterDays(maxBalance, "Maximum balance");
			}
		}
	}

	/** Monthly shares of a yearly entitlement are often quarters (15 a year = 1.25 a month). */
	static void requireQuarterDays(double days, String label) {
		if ((days * 4) % 1 != 0) {
			throw new InvalidRequestException(label + " must be a multiple of 0.25 (got " + days + ")");
		}
	}
}
