package com.operion.payroll;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

import com.operion.audit.AuditLogService;
import com.operion.common.InvalidRequestException;
import com.operion.hr.StaffProfile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * PAN, UAN, ESI number, PF opt-out and tax regime per staff member. Identifiers are validated by format only (the
 * numbers are not checked against any registry); blank means "not provided". PAN is never written to the audit log.
 */
@Service
public class StaffStatutoryDetailService {

	static final Pattern PAN = Pattern.compile("[A-Z]{5}[0-9]{4}[A-Z]");
	static final Pattern UAN = Pattern.compile("[0-9]{12}");
	static final Pattern ESI_NUMBER = Pattern.compile("[0-9]{17}");

	private final StaffStatutoryDetailRepository repository;
	private final AuditLogService auditLogService;

	public StaffStatutoryDetailService(StaffStatutoryDetailRepository repository, AuditLogService auditLogService) {
		this.repository = repository;
		this.auditLogService = auditLogService;
	}

	@Transactional(readOnly = true)
	public Optional<StaffStatutoryDetail> find(Long staffProfileId) {
		return repository.findByStaffProfileId(staffProfileId);
	}

	@Transactional(readOnly = true)
	public List<StaffStatutoryDetail> list() {
		return repository.findAll();
	}

	/** As below, never clearing an identifier: a null or blank PAN, UAN or ESI number leaves the stored one unchanged. */
	@Transactional
	public StaffStatutoryDetail upsert(StaffProfile staff, String pan, String uan, String esiNumber, boolean pfOptOut,
			String taxRegime, BigDecimal oldRegimeAnnualDeclared) {
		return upsert(staff, pan, false, uan, false, esiNumber, false, pfOptOut, taxRegime, oldRegimeAnnualDeclared);
	}

	/**
	 * Creates or updates a staff member's details. A null or blank PAN/UAN/ESI number means "unchanged" (a masked PAN read from
	 * a list must not erase the real one); the matching clear flag erases it explicitly and wins over any value sent with it.
	 */
	@Transactional
	public StaffStatutoryDetail upsert(StaffProfile staff, String pan, boolean clearPan, String uan, boolean clearUan,
			String esiNumber, boolean clearEsiNumber, boolean pfOptOut, String taxRegime, BigDecimal oldRegimeAnnualDeclared) {
		String panValue = normalised(pan, PAN, "PAN must be 5 letters, 4 digits and a letter (for example ABCDE1234F)", true);
		String uanValue = normalised(uan, UAN, "UAN must be 12 digits", false);
		String esiValue = normalised(esiNumber, ESI_NUMBER, "ESI number must be 17 digits", false);
		String regime = taxRegime == null || taxRegime.isBlank() ? "NEW" : taxRegime.trim().toUpperCase();
		if (!regime.equals("NEW") && !regime.equals("OLD")) {
			throw new InvalidRequestException("Tax regime must be NEW or OLD");
		}
		if (oldRegimeAnnualDeclared != null && oldRegimeAnnualDeclared.signum() < 0) {
			throw new InvalidRequestException("The declared old-regime amount cannot be negative");
		}
		StaffStatutoryDetail detail = repository.findByStaffProfileId(staff.getId()).orElse(null);
		boolean created = detail == null;
		Map<String, Object> before = created ? null : audit(detail);
		if (created) {
			detail = new StaffStatutoryDetail(staff);
		}
		detail.apply(clearPan ? null : panValue != null ? panValue : detail.getPan(),
				clearUan ? null : uanValue != null ? uanValue : detail.getUan(),
				clearEsiNumber ? null : esiValue != null ? esiValue : detail.getEsiNumber(),
				pfOptOut, regime, oldRegimeAnnualDeclared);
		detail = repository.save(detail);
		auditLogService.record("StaffStatutoryDetail", detail.getId(), created ? "CREATE" : "UPDATE", before, audit(detail));
		return detail;
	}

	private static String normalised(String value, Pattern pattern, String message, boolean upper) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String trimmed = value.trim();
		if (upper) {
			trimmed = trimmed.toUpperCase();
		}
		if (!pattern.matcher(trimmed).matches()) {
			throw new InvalidRequestException(message);
		}
		return trimmed;
	}

	private static Map<String, Object> audit(StaffStatutoryDetail detail) {
		Map<String, Object> map = new LinkedHashMap<>();
		map.put("panProvided", detail.getPan() != null);
		map.put("uanProvided", detail.getUan() != null);
		map.put("esiNumberProvided", detail.getEsiNumber() != null);
		map.put("pfOptOut", detail.isPfOptOut());
		map.put("taxRegime", detail.getTaxRegime());
		map.put("oldRegimeAnnualDeclared", detail.getOldRegimeAnnualDeclared());
		return map;
	}
}
