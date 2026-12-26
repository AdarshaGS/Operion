package com.operion.attendance.api;

import java.time.LocalDate;

/** skippedCount covers SUBMITTED registers that could not be locked (e.g. their academic year is closed). */
public record LockSubmittedRegistersResponse(LocalDate date, int lockedCount, int skippedCount) {
}
