package com.operion.payroll.api;

import java.math.BigDecimal;

import com.operion.hr.StaffProfile;
import com.operion.payroll.StaffStatutoryDetail;

/**
 * pan, uan and esiNumber are masked to its last four characters unless the caller may see it whole (detail endpoint, HR_PAYROLL_VIEW). exists is false
 * for a staff member with no statutory details saved yet: every detail field is then null (pfOptOut false).
 */
public record StaffStatutoryResponse(Long staffProfileId, String employeeCode, Long campusId, String staffName, String pan, String uan, String esiNumber,
		boolean pfOptOut, String taxRegime, BigDecimal oldRegimeAnnualDeclared, boolean exists) {

	public static StaffStatutoryResponse from(StaffStatutoryDetail detail, boolean fullPan) {
		StaffProfile staff = detail.getStaffProfile();
		return new StaffStatutoryResponse(staff.getId(), staff.getEmployeeCode(), campusIdOf(staff), nameOf(staff), fullPan ? detail.getPan() : mask(detail.getPan()),
				fullPan ? detail.getUan() : mask(detail.getUan()), fullPan ? detail.getEsiNumber() : mask(detail.getEsiNumber()), detail.isPfOptOut(), detail.getTaxRegime(), detail.getOldRegimeAnnualDeclared(), true);
	}

	/** The response for a staff member who has no details saved. */
	public static StaffStatutoryResponse empty(StaffProfile staff) {
		return new StaffStatutoryResponse(staff.getId(), staff.getEmployeeCode(), campusIdOf(staff), nameOf(staff), null, null, null, false, null, null, false);
	}

	private static Long campusIdOf(StaffProfile staff) {
		return staff.getCampus() == null ? null : staff.getCampus().getId();
	}

	private static String nameOf(StaffProfile staff) {
		var person = staff.getPerson();
		return (person.getFirstName() + " " + (person.getLastName() == null ? "" : person.getLastName())).trim();
	}

	static String mask(String value) {
		if (value == null || value.isEmpty()) {
			return value;
		}
		if (value.length() <= 4) {
			return "*".repeat(value.length());
		}
		return "*".repeat(value.length() - 4) + value.substring(value.length() - 4);
	}
}
