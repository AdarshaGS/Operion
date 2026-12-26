package com.operion.attendance.api;

import java.time.LocalDate;

/** {@code working} false means attendance can't be marked; {@code kind} is HOLIDAY or WEEKLY_OFF and {@code label} the reason. */
public record AttendanceDayStatusResponse(LocalDate date, boolean working, String kind, String label) {
}
