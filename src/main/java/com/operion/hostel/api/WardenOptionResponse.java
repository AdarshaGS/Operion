package com.operion.hostel.api;

import com.operion.hr.StaffProfile;

public record WardenOptionResponse(Long staffProfileId, String name, String employeeCode) {

	static WardenOptionResponse from(StaffProfile staff) {
		return new WardenOptionResponse(staff.getId(), HostelNames.of(staff.getPerson()), staff.getEmployeeCode());
	}
}
