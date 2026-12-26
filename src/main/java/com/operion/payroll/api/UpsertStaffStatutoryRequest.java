package com.operion.payroll.api;

import java.math.BigDecimal;

import jakarta.validation.constraints.Size;

/**
 * Formats (PAN, UAN, ESI number) are checked by the service. A null or blank identifier leaves the stored value unchanged;
 * clearPan / clearUan / clearEsiNumber erase it explicitly. Regime is NEW (default) or OLD.
 */
public record UpsertStaffStatutoryRequest(@Size(max = 10) String pan, boolean clearPan, @Size(max = 12) String uan, boolean clearUan,
		@Size(max = 17) String esiNumber, boolean clearEsiNumber, boolean pfOptOut, @Size(max = 10) String taxRegime,
		BigDecimal oldRegimeAnnualDeclared) {
}
