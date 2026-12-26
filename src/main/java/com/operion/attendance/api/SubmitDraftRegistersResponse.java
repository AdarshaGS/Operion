package com.operion.attendance.api;

import java.time.LocalDate;

/** skippedCount covers DRAFT registers the caller may mark but that could not be submitted (no marks saved, or a closed
 * academic year). Registers of sections the caller may not mark are left out of both counts. */
public record SubmitDraftRegistersResponse(LocalDate date, int submittedCount, int skippedCount) {
}
